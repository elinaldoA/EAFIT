// Envio dos convites gerados pela importação de alunos (Modo Personal), chamado
// a cada 10 minutos pelo pg_cron. Confere o SMTP (sem login, nada é reservado),
// pega da fila (ops_claim_trainer_invites) só o
// que pode sair agora, envia um e-mail por vez e conclui cada convite logo depois
// (ops_finish_trainer_invite, que também apaga o e-mail guardado). Convite
// suprimido (iv_suppressed) passa pela rodada sem enviar nada.
//
// Segurança: sem usuário logado (Verify JWT desativado; deploy com
// --no-verify-jwt), só aceita o header x-cron-secret. O destinatário e o texto
// vêm do banco, nunca de um corpo de requisição: ninguém usa esta função para
// disparar e-mail para endereço escolhido. Teto diário de envios e janela de
// 8h às 20h (Brasília) em _shared/trainerInvites.ts. Nada de dado do aluno vai
// para o log (só contagens).
//
// Secrets: CRON_SECRET, GMAIL_USER, GMAIL_APP_PASSWORD e INVITE_OPTOUT_SECRET
// (assina o link de descadastro). Faltando algum dos três últimos, nada é
// reservado nem enviado.
//
// Com ?dry=1 na URL, só devolve a janela e o teto, sem reservar nem enviar.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { isAuthorizedCronRequest } from '../_shared/cronAuth.ts';
import { sendEmailDetailed, verifyEmailTransport } from '../_shared/email.ts';
import { renderEmail } from '../_shared/emailLayout.ts';
import { nowInSaoPaulo } from '../_shared/engagement.ts';
import {
  INVITE_BATCH, INVITE_DAILY_SEND_CAP, inviteOptoutLinks, inviteOptoutToken, inviteSendWindowOpen, runInviteRound, trainerInviteEmail,
} from '../_shared/trainerInvites.ts';
import type { Lang } from '../_shared/lang.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const CRON_SECRET = Deno.env.get('CRON_SECRET');

const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

type Claimed = {
  iv_id: string; iv_email: string | null; iv_name: string | null; iv_lang: string; iv_hash: string;
  iv_trainer: string; iv_trainer_name: string | null; iv_code: string; iv_suppressed: boolean;
};

Deno.serve(async (req) => {
  if (!isAuthorizedCronRequest(req, CRON_SECRET)) return new Response('Unauthorized', { status: 401 });
  const startedAt = Date.now();

  const dry = new URL(req.url).searchParams.get('dry') === '1';
  const { hour } = nowInSaoPaulo();
  if (!inviteSendWindowOpen(hour)) return json({ window: false, sent: 0 });
  if (dry) return json({ dry: true, window: true, dailyCap: INVITE_DAILY_SEND_CAP, batch: INVITE_BATCH });

  const optoutSecret = Deno.env.get('INVITE_OPTOUT_SECRET');
  if (!optoutSecret) {
    console.error('send-trainer-invites: INVITE_OPTOUT_SECRET não configurado');
    return json({ error: 'config' }, 500);
  }
  if (!(await verifyEmailTransport())) return json({ error: 'smtp' }, 500);

  const { data, error } = await supabase.rpc('ops_claim_trainer_invites', { p_limit: INVITE_BATCH, p_daily_cap: INVITE_DAILY_SEND_CAP });
  if (error) {
    console.error('send-trainer-invites: claim falhou:', error.message);
    return json({ error: 'claim' }, 500);
  }
  const claimed = (data || []) as Claimed[];

  const count = await runInviteRound(claimed, {
    send: async (c) => {
      const lang: Lang = c.iv_lang === 'en' ? 'en' : 'pt';
      const links = inviteOptoutLinks(await inviteOptoutToken(c.iv_hash, c.iv_trainer, optoutSecret), SUPABASE_URL);
      const content = trainerInviteEmail({
        lang, trainerName: c.iv_trainer_name, studentName: c.iv_name, code: c.iv_code, unsubscribeUrl: links.page,
      });
      const r = await sendEmailDetailed(c.iv_email!, renderEmail(lang, content), { kind: 'convite-personal', listUnsubscribe: links.oneClick });
      if (r.status === 'sent') return null;
      // 'skipped' (sem secrets): nada foi tentado, como num login recusado.
      return r.status === 'skipped' ? { code: 'EAUTH' } : r.failure ?? {};
    },
    startedAt,
    finish: async (id, result) => {
      const { error: finishErr } = await supabase.rpc('ops_finish_trainer_invite', { p_id: id, p_result: result });
      // Fica em 'sending' e a próxima reserva marca como falha (não reenvia).
      if (finishErr) console.error('send-trainer-invites: registro falhou:', finishErr.message);
    },
  });

  return json({ window: true, claimed: claimed.length, ...count });
});
