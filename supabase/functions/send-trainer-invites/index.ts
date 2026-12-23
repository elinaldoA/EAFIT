// Envio dos convites gerados pela importação de alunos (Modo Personal), chamado
// a cada 10 minutos pelo pg_cron. Pega da fila (ops_claim_trainer_invites) só o
// que pode sair agora, envia o e-mail de convite e marca o resultado
// (ops_finish_trainer_invites, que também apaga o e-mail guardado).
//
// Segurança: sem usuário logado (Verify JWT desativado; deploy com
// --no-verify-jwt), só aceita o header x-cron-secret. O destinatário e o texto
// vêm do banco, nunca de um corpo de requisição: ninguém usa esta função para
// disparar e-mail para endereço escolhido. Teto diário de envios e janela de
// 8h às 20h (Brasília) em _shared/trainerInvites.ts. Nada de dado do aluno vai
// para o log (só contagens).
//
// Com ?dry=1 na URL, só devolve a janela e o teto, sem reservar nem enviar.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { isAuthorizedCronRequest } from '../_shared/cronAuth.ts';
import { sendEmailBatch } from '../_shared/email.ts';
import { renderEmail } from '../_shared/emailLayout.ts';
import { nowInSaoPaulo } from '../_shared/engagement.ts';
import {
  INVITE_BATCH, INVITE_DAILY_SEND_CAP, inviteOptoutLinks, inviteOptoutToken, inviteSendWindowOpen, trainerInviteEmail,
} from '../_shared/trainerInvites.ts';
import type { Lang } from '../_shared/lang.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const CRON_SECRET = Deno.env.get('CRON_SECRET');

const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

type Claimed = {
  iv_id: string; iv_email: string; iv_name: string | null; iv_lang: string; iv_hash: string;
  iv_trainer_name: string; iv_code: string;
};

Deno.serve(async (req) => {
  if (!isAuthorizedCronRequest(req, CRON_SECRET)) return new Response('Unauthorized', { status: 401 });

  const dry = new URL(req.url).searchParams.get('dry') === '1';
  const { hour } = nowInSaoPaulo();
  if (!inviteSendWindowOpen(hour)) return json({ window: false, sent: 0 });
  if (dry) return json({ dry: true, window: true, dailyCap: INVITE_DAILY_SEND_CAP, batch: INVITE_BATCH });

  const { data, error } = await supabase.rpc('ops_claim_trainer_invites', { p_limit: INVITE_BATCH, p_daily_cap: INVITE_DAILY_SEND_CAP });
  if (error) {
    console.error('send-trainer-invites: claim falhou:', error.message);
    return json({ error: 'claim' }, 500);
  }
  const claimed = (data || []) as Claimed[];
  if (!claimed.length) return json({ window: true, claimed: 0, sent: 0 });

  const queue = [];
  for (const c of claimed) {
    const lang: Lang = c.iv_lang === 'en' ? 'en' : 'pt';
    const links = inviteOptoutLinks(await inviteOptoutToken(c.iv_hash, SERVICE_ROLE_KEY), SUPABASE_URL);
    const content = trainerInviteEmail({
      lang, trainerName: c.iv_trainer_name, studentName: c.iv_name, code: c.iv_code, unsubscribeUrl: links.page,
    });
    queue.push({ to: c.iv_email, email: renderEmail(lang, content), options: { kind: 'convite-personal', listUnsubscribe: links.oneClick } });
  }

  const sentIdx = new Set<number>();
  // concorrência 2: o Gmail derruba quem dispara rápido demais
  await sendEmailBatch(queue, 2, (i) => sentIdx.add(i));

  const sent = claimed.filter((_, i) => sentIdx.has(i)).map((c) => c.iv_id);
  const failed = claimed.filter((_, i) => !sentIdx.has(i)).map((c) => c.iv_id);
  const { error: finishErr } = await supabase.rpc('ops_finish_trainer_invites', { p_sent: sent, p_failed: failed });
  if (finishErr) console.error('send-trainer-invites: registro falhou:', finishErr.message); // 'sending' volta à fila em 15 min

  return json({ window: true, claimed: claimed.length, sent: sent.length, failed: failed.length });
});
