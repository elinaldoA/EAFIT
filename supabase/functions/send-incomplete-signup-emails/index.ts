// E-mail de cadastro incompleto, chamado todo dia às 11:15 (Brasília) pelo
// pg_cron: quem criou a conta e parou antes de usar o app (e-mail nunca
// confirmado, ou onboarding sem terminar) recebe até 3 lembretes pedindo para
// concluir o cadastro (regras em _shared/incompleteSignup.ts).
//
// O que já foi enviado fica em incomplete_signup_emails; por isso o primeiro
// disparo alcança as contas que já estavam paradas e ninguém recebe o mesmo
// passo duas vezes. Mesmo padrão de send-activation-emails: sem usuário logado,
// Verify JWT desativado, age via service role e só aceita o header
// x-cron-secret. Fica de fora quem se descadastrou, admin e conta suspensa.
//
// Push (complemento, só quem já entrou no app e tem aparelho cadastrado): ver
// _shared/incompleteSignup.ts. O passo é registrado se algum canal entregou.
//
// Com ?dry=1 na URL, só conta quem receberia hoje e não envia nada.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { isAuthorizedCronRequest } from '../_shared/cronAuth.ts';
import { sendEmailBatch } from '../_shared/email.ts';
import { sendOnce } from '../_shared/sendOnce.ts';
import { configureVapid, sendWebPush } from '../_shared/webpush.ts';
import { loadLangs } from '../_shared/lang.ts';
import type { Quiet } from '../_shared/quietHours.ts';
import type { NotifyLevel } from '../_shared/notifyLevel.ts';
import { type BulkEmailItem, bulkEmailItem, loadEmailUsers } from '../_shared/emailRecipients.ts';
import { emailOptedIn } from '../_shared/emailPrefs.ts';
import { firstNameOf, incompleteSignupEmail } from '../_shared/emailTexts.ts';
import { nowInSaoPaulo } from '../_shared/engagement.ts';
import {
  type IncompleteKind,
  type IncompleteStep,
  incompleteKind,
  incompletePushDecision,
  incompletePushText,
  incompletePushWanted,
  incompleteStepFor,
  type SentStep,
} from '../_shared/incompleteSignup.ts';
import { MAX_BULK_EMAILS } from '../_shared/weeklyEmails.ts';
import { fetchAll } from '../_shared/paginate.ts';
import { loadSubscriptions } from '../_shared/subscriptions.ts';
import { linkSecret } from '../_shared/linkSecret.ts';
import { hidden } from '../_shared/errors.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const CRON_SECRET = Deno.env.get('CRON_SECRET');

configureVapid();

const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

// Passos já enviados às contas dadas.
async function sentSteps(ids: string[]): Promise<Map<string, SentStep[]>> {
  const out = new Map<string, SentStep[]>();
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await supabase
      .from('incomplete_signup_emails')
      .select('user_id, step, sent_on')
      .in('user_id', ids.slice(i, i + 200));
    if (error) throw new Error(`incomplete_signup_emails: ${error.message}`);
    for (const r of (data || []) as { user_id: string; step: number; sent_on: string }[]) {
      const list = out.get(r.user_id) || [];
      list.push({ step: r.step, sentDate: r.sent_on });
      out.set(r.user_id, list);
    }
  }
  return out;
}

type Sub = { user_id: string; endpoint: string; p256dh: string; auth: string };

// Aparelhos cadastrados (push) das contas dadas.
async function subsByUser(ids: string[]): Promise<Map<string, Sub[]>> {
  const out = new Map<string, Sub[]>();
  const { data, error } = await loadSubscriptions(supabase, ids);
  if (error) throw new Error(`push_subscriptions: ${error.message}`);
  for (const r of (data || []) as Sub[]) {
    const list = out.get(r.user_id) || [];
    list.push(r);
    out.set(r.user_id, list);
  }
  return out;
}

Deno.serve(async (req) => {
  if (!isAuthorizedCronRequest(req, CRON_SECRET)) return new Response('Unauthorized', { status: 401 });

  const dry = new URL(req.url).searchParams.get('dry') === '1';
  const { date: today, hour } = nowInSaoPaulo();

  const { data: admins, error: adminsErr } = await supabase.from('profiles').select('id').eq('is_admin', true);
  if (adminsErr) return json({ error: hidden('send-incomplete-signup-emails', adminsErr) }, 500);
  const skipIds = new Set((admins || []).map((a) => a.id as string));

  // Personal usa o app no modo Personal sem passar pelo onboarding de aluno (sem
  // peso), então não está com o cadastro incompleto.
  const { data: trainers, error: trainersErr } = await fetchAll((from, to) =>
    supabase.from('trainers').select('user_id').order('user_id').range(from, to));
  if (trainersErr) return json({ error: hidden('send-incomplete-signup-emails', trainersErr) }, 500);
  for (const t of trainers || []) skipIds.add(t.user_id as string);

  // Candidatas: cadastro incompleto, fora admin/personal/conta suspensa. Cada canal
  // tem o seu opt-out: o e-mail respeita notifyEmail; o push, a central de notificações.
  const now = new Date();
  const incomplete = (await loadEmailUsers(supabase)).filter((u) => {
    if (skipIds.has(u.id)) return false;
    if (u.bannedUntil && new Date(u.bannedUntil).getTime() > now.getTime()) return false;
    return !!incompleteKind(u);
  });
  if (!incomplete.length) return json({ incomplete: 0, eligible: 0, sent: 0, pushed: 0 });

  let sent: Map<string, SentStep[]>;
  try {
    sent = await sentSteps(incomplete.map((u) => u.id));
  } catch (err) {
    return json({ error: (err as Error).message }, 500);
  }

  // Contas mais novas primeiro: são as que ainda têm mais chance de voltar.
  const dueAll = incomplete
    .map((u) => ({
      user: u,
      kind: incompleteKind(u) as IncompleteKind,
      step: incompleteStepFor(nowInSaoPaulo(new Date(u.createdAt)).date, today, sent.get(u.id) || []),
    }))
    .filter((t): t is typeof t & { step: IncompleteStep } => t.step !== null)
    .sort((a, b) => b.user.createdAt.localeCompare(a.user.createdAt));

  // Push só entra onde há aparelho; sem e-mail possível nem aparelho, não há o que enviar.
  const pushCandidates = dueAll.filter((t) => incompletePushWanted(t.kind, t.step));
  let subs = new Map<string, Sub[]>();
  try {
    subs = await subsByUser(pushCandidates.map((t) => t.user.id));
  } catch (err) {
    console.error('send-incomplete-signup-emails:', (err as Error).message); // push é complemento: segue só com e-mail
  }
  const canEmail = (t: (typeof dueAll)[number]) => !!t.user.email && t.user.confirmed && emailOptedIn(t.user.meta);
  const canPush = (t: (typeof dueAll)[number]) => incompletePushWanted(t.kind, t.step) && (subs.get(t.user.id)?.length || 0) > 0;
  const targets = dueAll.filter((t) => canEmail(t) || canPush(t));

  const counts = {
    incomplete: incomplete.length,
    eligible: targets.length,
    confirm: targets.filter((t) => t.kind === 'confirm').length,
    profile: targets.filter((t) => t.kind === 'profile').length,
    pushDevices: targets.filter(canPush).length,
  };
  if (dry) return json({ dry: true, ...counts });
  if (targets.length > MAX_BULK_EMAILS) {
    console.error(`send-incomplete-signup-emails: ${targets.length} destinatários, enviando só ${MAX_BULK_EMAILS} (limite diário do Gmail)`);
  }

  const batch = targets.slice(0, MAX_BULK_EMAILS);
  const env = { supabaseUrl: SUPABASE_URL, secret: linkSecret(SERVICE_ROLE_KEY) };

  // E-mail.
  const emailTargets = batch.filter(canEmail);
  const queue: BulkEmailItem[] = [];
  for (const t of emailTargets) {
    queue.push(await bulkEmailItem(t.user, (lang, name) => incompleteSignupEmail(lang, t.kind, t.step, name), env, 'cadastro-incompleto'));
  }
  const emailed = new Set<string>();
  const sentCount = await sendEmailBatch(queue, undefined, (index) => emailed.add(emailTargets[index].user.id),
    async (index, send) => {
      const { user, step } = emailTargets[index];
      const result = await sendOnce(supabase, `cadastro:${step}`, user.id, send);
      // Saiu numa execução anterior que não chegou a registrar: registra agora.
      if (result === 'taken') emailed.add(user.id);
      return result === 'sent';
    });

  // Push.
  const pushTargets = batch.filter(canPush);
  const pushed = new Set<string>();
  if (pushTargets.length) {
    const quiet = new Map<string, Quiet>();
    const levels = new Map<string, NotifyLevel>();
    const langs = await loadLangs(supabase, pushTargets.map((t) => t.user.id), quiet, levels);
    for (const t of pushTargets) {
      if (incompletePushDecision(levels.get(t.user.id), quiet.get(t.user.id), hour) !== 'send') continue;
      const text = incompletePushText(langs.get(t.user.id) || 'pt', t.step as 1 | 2, firstNameOf(t.user.meta));
      const result = await sendOnce(supabase, `cadastro-push:${t.step}`, t.user.id, async () => {
        let delivered = false;
        for (const sub of subs.get(t.user.id) || []) {
          const push = await sendWebPush(sub, { ...text, tag: `incomplete-signup-${t.step}` });
          if (push === 'sent') delivered = true;
          else if (push === 'stale') await supabase.rpc('push_drop_stale', { p_endpoints: [sub.endpoint] });
        }
        return delivered;
      });
      if (result !== 'failed') pushed.add(t.user.id);
    }
  }

  // Registra só o que saiu; se falhar aqui, o passo é tentado de novo amanhã.
  const delivered = batch
    .filter((t) => emailed.has(t.user.id) || pushed.has(t.user.id))
    .map((t) => ({
      user_id: t.user.id, step: t.step, kind: t.kind, sent_on: today,
      email_sent: emailed.has(t.user.id), push_sent: pushed.has(t.user.id),
    }));
  if (delivered.length) {
    const { error } = await supabase.from('incomplete_signup_emails').upsert(delivered, { onConflict: 'user_id,step', ignoreDuplicates: true });
    if (error) console.error('send-incomplete-signup-emails: registro dos envios falhou:', error.message);
  }

  return json({ ...counts, sent: sentCount, pushed: pushed.size });
});
