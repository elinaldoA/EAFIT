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
// Com ?dry=1 na URL, só conta quem receberia hoje e não envia nada.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { isAuthorizedCronRequest } from '../_shared/cronAuth.ts';
import { sendEmailBatch } from '../_shared/email.ts';
import { type BulkEmailItem, bulkEmailItem, loadEmailUsers } from '../_shared/emailRecipients.ts';
import { emailOptedIn } from '../_shared/emailPrefs.ts';
import { incompleteSignupEmail } from '../_shared/emailTexts.ts';
import { nowInSaoPaulo } from '../_shared/engagement.ts';
import {
  type IncompleteKind,
  type IncompleteStep,
  incompleteKind,
  incompleteStepFor,
  type SentStep,
} from '../_shared/incompleteSignup.ts';
import { MAX_BULK_EMAILS } from '../_shared/weeklyEmails.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const CRON_SECRET = Deno.env.get('CRON_SECRET');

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

Deno.serve(async (req) => {
  if (!isAuthorizedCronRequest(req, CRON_SECRET)) return new Response('Unauthorized', { status: 401 });

  const dry = new URL(req.url).searchParams.get('dry') === '1';
  const { date: today } = nowInSaoPaulo();

  const { data: admins, error: adminsErr } = await supabase.from('profiles').select('id').eq('is_admin', true);
  if (adminsErr) return json({ error: adminsErr.message }, 500);
  const skipIds = new Set((admins || []).map((a) => a.id as string));

  // Personal usa o app no modo Personal sem passar pelo onboarding de aluno (sem
  // peso), então não está com o cadastro incompleto.
  const { data: trainers, error: trainersErr } = await supabase.from('trainers').select('user_id');
  if (trainersErr) return json({ error: trainersErr.message }, 500);
  for (const t of trainers || []) skipIds.add(t.user_id as string);

  const now = new Date();
  const incomplete = (await loadEmailUsers(supabase)).filter((u) => {
    if (!u.email || skipIds.has(u.id) || !emailOptedIn(u.meta)) return false;
    if (u.bannedUntil && new Date(u.bannedUntil).getTime() > now.getTime()) return false;
    return !!incompleteKind(u);
  });
  if (!incomplete.length) return json({ incomplete: 0, eligible: 0, sent: 0 });

  let sent: Map<string, SentStep[]>;
  try {
    sent = await sentSteps(incomplete.map((u) => u.id));
  } catch (err) {
    return json({ error: (err as Error).message }, 500);
  }

  // Contas mais novas primeiro: são as que ainda têm mais chance de voltar.
  const targets = incomplete
    .map((u) => ({
      user: u,
      kind: incompleteKind(u) as IncompleteKind,
      step: incompleteStepFor(nowInSaoPaulo(new Date(u.createdAt)).date, today, sent.get(u.id) || []),
    }))
    .filter((t): t is typeof t & { step: IncompleteStep } => t.step !== null)
    .sort((a, b) => b.user.createdAt.localeCompare(a.user.createdAt));

  const counts = {
    incomplete: incomplete.length,
    eligible: targets.length,
    confirm: targets.filter((t) => t.kind === 'confirm').length,
    profile: targets.filter((t) => t.kind === 'profile').length,
  };
  if (dry) return json({ dry: true, ...counts });
  if (targets.length > MAX_BULK_EMAILS) {
    console.error(`send-incomplete-signup-emails: ${targets.length} destinatários, enviando só ${MAX_BULK_EMAILS} (limite diário do Gmail)`);
  }

  const batch = targets.slice(0, MAX_BULK_EMAILS);
  const env = { supabaseUrl: SUPABASE_URL, secret: SERVICE_ROLE_KEY };
  const queue: BulkEmailItem[] = [];
  for (const t of batch) {
    queue.push(await bulkEmailItem(t.user, (lang, name) => incompleteSignupEmail(lang, t.kind, t.step, name), env, 'cadastro-incompleto'));
  }

  const delivered: { user_id: string; step: number; kind: string; sent_on: string }[] = [];
  const sentCount = await sendEmailBatch(queue, undefined, (index) => {
    const t = batch[index];
    delivered.push({ user_id: t.user.id, step: t.step, kind: t.kind, sent_on: today });
  });

  // Registra só o que saiu; se falhar aqui, o passo é tentado de novo amanhã.
  if (delivered.length) {
    const { error } = await supabase.from('incomplete_signup_emails').upsert(delivered, { onConflict: 'user_id,step', ignoreDuplicates: true });
    if (error) console.error('send-incomplete-signup-emails: registro dos envios falhou:', error.message);
  }

  return json({ ...counts, sent: sentCount });
});
