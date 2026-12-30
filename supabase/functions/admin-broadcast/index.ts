// Envia push manual (do backoffice) pra todos os usuários ou pra uma lista
// específica. Mesmo padrão de auth de admin-users/index.ts: cliente anon com
// o JWT do chamador pra identificar quem pediu, confirma is_admin() (com 2ª etapa)
// antes de qualquer coisa, só então usa a service role pra agir.
//
// Com `email` no corpo, manda também por e-mail:
//   'aviso'    comunicado — só pra quem não se descadastrou (Perfil ou link do
//              rodapé), com e-mail confirmado e conta ativa; no envio "para
//              todos" os admins ficam de fora;
//   'resposta' resposta a um feedback da própria pessoa — vai sempre, por ser
//              continuação de uma conversa que ela começou.
//
// Com `audience: 'influenciadores'` ou `'embaixadores'` (Pessoas → Embaixadores
// e influenciadores) é um recado da equipe para esse grupo (só os ativos): a
// lista sai do banco, nunca do corpo; fica em user_notifications com kind
// 'influenciador' ou 'embaixador' (aba Recados do modo do programa,
// app-react/src/program/) e o push abre essa aba. Sem e-mail.
//
// Repetir o mesmo comunicado no mesmo dia (ex.: depois de estourar o tempo) não
// manda o e-mail de novo a quem já recebeu (send_claims, como nas automáticas).
//
// Título e texto podem ter {nome}, {treinos_mes} e {dias_sem_treinar}: cada
// pessoa recebe com os próprios valores (push, caixa do app e e-mail).
import { createClient } from 'npm:@supabase/supabase-js@2';
import { configureVapid, sendWebPushAll } from '../_shared/webpush.ts';
import { GENERIC_ERROR } from '../_shared/errors.ts';
import { corsHeadersFor } from '../_shared/cors.ts';
import { listAllUserIds, saveInbox } from '../_shared/inbox.ts';
import { sendEmailBatch } from '../_shared/email.ts';
import { renderEmail } from '../_shared/emailLayout.ts';
import { type BulkEmailItem, bulkEmailItem, loadEmailUsers } from '../_shared/emailRecipients.ts';
import { broadcastEmail, feedbackReplyEmail, firstNameOf } from '../_shared/emailTexts.ts';
import { langOf } from '../_shared/lang.ts';
import { linkSecret } from '../_shared/linkSecret.ts';
import { canReceiveBulkEmail, MAX_BULK_EMAILS } from '../_shared/weeklyEmails.ts';
import { type BroadcastVars, loadBroadcastVars, personalize, usesVars } from '../_shared/broadcastVars.ts';
import { loadSubscriptions } from '../_shared/subscriptions.ts';
import { fetchAll } from '../_shared/paginate.ts';
import { sendOnce } from '../_shared/sendOnce.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY')!;
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

configureVapid();

// Mesmo título e texto no mesmo dia (horário de Brasília) = mesmo comunicado.
async function broadcastKey(title: string, message: string): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify([title, message])));
  const day = new Date(Date.now() - 3 * 3_600_000).toISOString().slice(0, 10);
  return `aviso-manual:${day}:${Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, '0')).join('').slice(0, 32)}`;
}

Deno.serve(async (req) => {
  const corsHeaders = corsHeadersFor(req);
  function json(body: unknown, status = 200) {
    return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  }
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  const authHeader = req.headers.get('Authorization') || '';
  const callerClient = createClient(SUPABASE_URL, ANON_KEY, {
    global: { headers: { Authorization: authHeader } },
  });

  const { data: userRes, error: userErr } = await callerClient.auth.getUser();
  if (userErr || !userRes?.user) return json({ error: 'Não autenticado.' }, 401);
  const callerId = userRes.user.id;

  // is_admin() exige sessão com 2ª etapa (aal2): senha sozinha não basta.
  const { data: isAdmin, error: adminErr } = await callerClient.rpc('is_admin');
  if (adminErr || isAdmin !== true) return json({ error: 'Acesso negado.' }, 403);
  // Enviar é escrita: pede a área do papel ("Só leitura" é admin, mas não envia).
  const { data: canSend, error: areaErr } = await callerClient.rpc('admin_can', { area: 'notifications' });
  if (areaErr || canSend !== true) return json({ error: 'Seu perfil não tem a área Notificações.' }, 403);

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json({ error: 'Corpo inválido.' }, 400);
  }

  const { title, body: message, email, audience } = body as {
    title?: string; body?: string; targetUserIds?: string[]; email?: 'aviso' | 'resposta'; audience?: string;
  };
  let { targetUserIds } = body as { targetUserIds?: string[] };
  if (!title || !message) return json({ error: 'Faltam "title" e "body".' }, 400);
  // Sem a lista, o envio é para todos. Lista vazia ou malformada é erro de quem
  // chamou e não pode virar envio para a base inteira.
  if (targetUserIds != null && !(Array.isArray(targetUserIds) && targetUserIds.length > 0)) {
    return json({ error: 'Nenhum destinatário.' }, 400);
  }
  // A resposta ignora o descadastro: só para quem abriu a conversa.
  if (email === 'resposta' && !targetUserIds) return json({ error: 'A resposta precisa de um destinatário.' }, 400);

  const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);

  const AUDIENCES: Record<string, string> = { influenciadores: 'influenciador', embaixadores: 'embaixador' };
  const programKind = audience === undefined ? null : AUDIENCES[audience] ?? '';
  if (programKind === '') return json({ error: 'Público inválido.' }, 400);
  const toProgram = programKind !== null;
  if (toProgram) {
    const { data: members, error: membersErr } = await fetchAll((from, to) => admin
      .from('ambassadors')
      .select('user_id')
      .eq('kind', programKind)
      .eq('active', true)
      .not('user_id', 'is', null)
      .order('user_id').range(from, to));
    if (membersErr) {
      console.error('admin-broadcast:', membersErr.message);
      return json({ error: GENERIC_ERROR }, 500);
    }
    targetUserIds = (members || []).map((r) => r.user_id as string);
    if (!targetUserIds.length) {
      return json({ error: programKind === 'embaixador' ? 'Nenhum embaixador ativo.' : 'Nenhum influenciador ativo.' }, 400);
    }
  }

  const { data: subs, error: subsErr } = await loadSubscriptions(admin, Array.isArray(targetUserIds) && targetUserIds.length > 0 ? targetUserIds : null);
  if (subsErr) {
    console.error('admin-broadcast:', subsErr.message);
    return json({ error: GENERIC_ERROR }, 500);
  }

  const targeted = Array.isArray(targetUserIds) && targetUserIds.length > 0;
  const vars: Map<string, BroadcastVars> | null = usesVars(title, message)
    ? await loadBroadcastVars(admin, targeted ? targetUserIds! : null)
    : null;
  const textFor = (userId: string) => vars
    ? { title: personalize(title, vars.get(userId)), body: personalize(message, vars.get(userId)) }
    : { title, body: message };

  // O id vai no push (o app avisa recebimento e clique: push_events) e na caixa do app.
  const campaign = crypto.randomUUID();
  const { sent, stale } = await sendWebPushAll(subs || [], (sub) => {
    const text = { ...textFor(sub.user_id), campaign };
    return toProgram ? { ...text, tag: 'program-message' } : text;
  });
  if (stale.length) await admin.rpc('push_drop_stale', { p_endpoints: stale });

  const inboxIds = targeted ? targetUserIds : await listAllUserIds(admin);
  await saveInbox(admin, inboxIds!, (userId) => ({ kind: programKind ?? 'aviso', ...textFor(userId), campaign }));

  let emailTargetCount: number | undefined;
  let emailSent: number | undefined;
  let emailSkipped: number | undefined;
  if (!toProgram && (email === 'aviso' || email === 'resposta')) {
    const users = await loadEmailUsers(admin, targeted ? targetUserIds : undefined);
    let items: BulkEmailItem[];
    // Dono de cada item, na mesma ordem: só os comunicados reservam envio.
    let claimIds: string[] = [];
    if (email === 'resposta') {
      items = users.filter((u) => u.email).map((u) => {
        const lang = langOf(u.meta);
        return { to: u.email!, email: renderEmail(lang, feedbackReplyEmail(lang, textFor(u.id).body, firstNameOf(u.meta))), options: { kind: 'resposta' } };
      });
    } else {
      let recipients = users.filter((u) => canReceiveBulkEmail(u));
      if (!targeted) {
        const { data: admins } = await admin.from('profiles').select('id').eq('is_admin', true);
        const adminIds = new Set((admins || []).map((a) => a.id as string));
        recipients = recipients.filter((u) => !adminIds.has(u.id));
      }
      // O teste "só para mim" precisa poder ser repetido.
      const selfTest = targeted && targetUserIds!.every((id) => id === callerId);
      if (!selfTest) claimIds = recipients.map((u) => u.id);
      const env = { supabaseUrl: SUPABASE_URL, secret: linkSecret(SERVICE_ROLE_KEY) };
      items = await Promise.all(recipients.map((u) => {
        const text = textFor(u.id);
        return bulkEmailItem(u, (lang, name) => broadcastEmail(lang, text.title, text.body, name), env, 'aviso');
      }));
    }
    // Teto diário do Gmail: o que passar disso não é enviado (o admin vê a diferença nos números).
    emailTargetCount = items.length;
    const key = claimIds.length ? await broadcastKey(title, message) : '';
    let skipped = 0;
    emailSent = await sendEmailBatch(items.slice(0, MAX_BULK_EMAILS), undefined, undefined, async (index, send) => {
      if (!claimIds.length) return send();
      const result = await sendOnce(admin, key, claimIds[index], send);
      if (result === 'taken') skipped++;
      return result === 'sent';
    });
    emailSkipped = skipped;
  }

  await admin.from('admin_audit_log').insert({
    admin_id: callerId,
    // Resposta a um feedback é conversa com uma pessoa: o registro aponta para ela
    // (a exclusão da conta limpa os detalhes) e não guarda o texto.
    target_user_id: email === 'resposta' && targetUserIds!.length === 1 ? targetUserIds![0] : null,
    action: 'broadcastPush',
    details: {
      title, ...(email === 'resposta' ? { reply: true } : { body: message }), campaign, targetCount: subs?.length || 0, sent, emailTargetCount, emailSent, emailSkipped,
      ...(toProgram ? { audience, recipients: targetUserIds!.length } : {}),
    },
  });

  return json({
    ok: true, targetCount: subs?.length || 0, sent, emailTargetCount, emailSent, emailSkipped,
    ...(toProgram ? { recipients: targetUserIds!.length } : {}),
  });
});
