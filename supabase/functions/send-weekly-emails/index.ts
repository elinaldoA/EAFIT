// E-mail semanal, chamado pelo pg_cron na segunda de manhã: resumo da semana
// pra quem treinou, convite pra voltar pra quem parou há 1 a 4 semanas e,
// passado isso, a pesquisa "por que você parou?" — uma vez por período parado,
// com texto diferente pra quem sumiu do app e pra quem entra mas não treina
// (regras em _shared/weeklyEmails.ts; respostas em inactivity-reason). Mesmo
// padrão de send-engagement: sem usuário logado, Verify JWT desativado, age
// via service role e só aceita o header x-cron-secret.
//
// É independente dos lembretes por push (send-reminders, send-engagement):
// alcança também quem não ativou as notificações ou desinstalou o app. Só
// recebe quem tem e-mail confirmado e não se descadastrou (Perfil ou link do
// rodapé); admin, conta suspensa e quem está em modo pausa ficam de fora.
//
// Com ?dry=1 na URL, só conta quem receberia (em qualquer dia da semana) e
// não envia nada: serve pra conferir os números antes de ligar o cron.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { isAuthorizedCronRequest } from '../_shared/cronAuth.ts';
import { sendEmailBatch } from '../_shared/email.ts';
import { sendOnce } from '../_shared/sendOnce.ts';
import { type BulkEmailItem, bulkEmailItem, loadEmailUsers } from '../_shared/emailRecipients.ts';
import { bikeWeeklySummaryEmail, comebackEmail, inactivityEmail, runWeeklySummaryEmail, walkWeeklySummaryEmail, weeklySummaryEmail } from '../_shared/emailTexts.ts';
import { inboxFromEmail, type InboxItem, saveInbox } from '../_shared/inbox.ts';
import { langOf } from '../_shared/lang.ts';
import { isRunner, sportOf, usesGym, weeklyKmGoal } from '../_shared/sport.ts';
import { nowInSaoPaulo } from '../_shared/engagement.ts';
import { surveyLink, surveyToken } from '../_shared/inactivity.ts';
import {
  type ActivityState, canReceiveBulkEmail, isPaused, MAX_BULK_EMAILS, weeklyEmailFor, type WhyEmail,
} from '../_shared/weeklyEmails.ts';
import { linkSecret } from '../_shared/linkSecret.ts';
import { hidden } from '../_shared/errors.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const CRON_SECRET = Deno.env.get('CRON_SECRET');

const DEFAULT_WEEKLY_GOAL = 5; // mesmo padrão do resumo por push (send-reminders)
const HISTORY_LOOKBACK_DAYS = 35; // semana passada + as 4 semanas do convite pra voltar
const PAGE = 1000; // o PostgREST devolve no máximo 1000 linhas por consulta

const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

type Workout = { id: string; user_id: string; workout_date: string };
type SetRow = { workout_id: string; carga: string | number | null };
type StateRow = { st_user: string; st_last_workout: string | null; st_last_seen: string | null; st_last_asked: string | null };
type State = ActivityState & { lastWorkoutDate: string | null };

type WalkWeekRow = { ww_user: string; ww_steps: number | string; ww_walks: number | string; ww_prev_steps: number | string };

// Passos e caminhadas da semana passada (e passos da anterior) de cada conta que
// caminhou: base do e-mail de quem está no módulo de caminhada.
async function loadWalkWeeks(): Promise<Map<string, { steps: number; walks: number; prev: number }>> {
  const out = new Map<string, { steps: number; walks: number; prev: number }>();
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase.rpc('email_walk_week').range(from, from + PAGE - 1);
    if (error) {
      console.error('email_walk_week error:', error.message);
      break;
    }
    for (const r of (data || []) as WalkWeekRow[]) {
      out.set(r.ww_user, { steps: Number(r.ww_steps) || 0, walks: Number(r.ww_walks) || 0, prev: Number(r.ww_prev_steps) || 0 });
    }
    if (!data || data.length < PAGE) break;
  }
  return out;
}

type RideWeekRow = { bw_user: string; bw_meters: number | string; bw_rides: number | string; bw_prev_meters: number | string };

// Km e pedais da semana passada (e km da anterior) de cada conta que pedalou:
// base do e-mail de quem está no módulo de ciclismo.
async function loadRideWeeks(): Promise<Map<string, { meters: number; rides: number; prev: number }>> {
  const out = new Map<string, { meters: number; rides: number; prev: number }>();
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase.rpc('email_ride_week').range(from, from + PAGE - 1);
    if (error) {
      console.error('email_ride_week error:', error.message);
      break;
    }
    for (const r of (data || []) as RideWeekRow[]) {
      out.set(r.bw_user, { meters: Number(r.bw_meters) || 0, rides: Number(r.bw_rides) || 0, prev: Number(r.bw_prev_meters) || 0 });
    }
    if (!data || data.length < PAGE) break;
  }
  return out;
}

type RunWeekRow = { rw_user: string; rw_meters: number | string; rw_runs: number | string; rw_prev_meters: number | string };

// Km e corridas da semana passada (e km da anterior) de cada conta que correu:
// base do e-mail de quem está no módulo de corrida. Sem a função no banco
// (migration ainda não aplicada), ninguém de corrida recebe o resumo.
async function loadRunWeeks(): Promise<Map<string, { meters: number; runs: number; prev: number }>> {
  const out = new Map<string, { meters: number; runs: number; prev: number }>();
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase.rpc('email_run_week').range(from, from + PAGE - 1);
    if (error) {
      console.error('email_run_week error:', error.message);
      break;
    }
    for (const r of (data || []) as RunWeekRow[]) {
      out.set(r.rw_user, { meters: Number(r.rw_meters) || 0, runs: Number(r.rw_runs) || 0, prev: Number(r.rw_prev_meters) || 0 });
    }
    if (!data || data.length < PAGE) break;
  }
  return out;
}

// Último treino, último acesso e última pesquisa de cada conta. Se falhar
// (ex.: migration ainda não aplicada) devolve null: o envio segue só com
// resumo e convite pra voltar, sem a pesquisa de inatividade.
async function loadInactivityState(): Promise<Map<string, State> | null> {
  const out = new Map<string, State>();
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase.rpc('email_inactivity_state').range(from, from + PAGE - 1);
    if (error) {
      console.error('email_inactivity_state error:', error.message);
      return null;
    }
    for (const r of (data || []) as StateRow[]) {
      out.set(r.st_user, { lastWorkoutDate: r.st_last_workout, lastSeenDate: r.st_last_seen, lastAskedDate: r.st_last_asked });
    }
    if (!data || data.length < PAGE) break;
  }
  return out;
}

Deno.serve(async (req) => {
  if (!isAuthorizedCronRequest(req, CRON_SECRET)) return new Response('Unauthorized', { status: 401 });

  // O cron já roda só na segunda; a checagem evita reenvio se alguém
  // reagendar o job errado.
  const dry = new URL(req.url).searchParams.get('dry') === '1';
  const { date: today, dow } = nowInSaoPaulo();
  if (dow !== 1 && !dry) return json({ skipped: 'só às segundas' });

  const { data: admins, error: adminsErr } = await supabase.from('profiles').select('id').eq('is_admin', true);
  if (adminsErr) return json({ error: hidden('send-weekly-emails', adminsErr) }, 500);
  const adminIds = new Set((admins || []).map((a) => a.id as string));

  const users = (await loadEmailUsers(supabase))
    .filter((u) => !adminIds.has(u.id) && canReceiveBulkEmail(u) && !isPaused(u.meta, today));
  if (!users.length) return json({ summary: 0, comeback: 0, sent: 0 });

  const workouts: Workout[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from('workouts')
      .select('id, user_id, workout_date')
      .eq('completed', true)
      .gte('workout_date', addDays(today, -HISTORY_LOOKBACK_DAYS))
      .order('id')
      .range(from, from + PAGE - 1);
    if (error) return json({ error: hidden('send-weekly-emails', error) }, 500);
    workouts.push(...((data || []) as Workout[]));
    if (!data || data.length < PAGE) break;
  }

  const weekStart = addDays(today, -7);
  const weekEnd = addDays(today, -1);
  const lastWorkout = new Map<string, string>();
  const weekCount = new Map<string, number>();
  const weekWorkoutUser = new Map<string, string>();
  for (const w of workouts) {
    if (w.workout_date > today) continue;
    if (!lastWorkout.has(w.user_id) || w.workout_date > lastWorkout.get(w.user_id)!) lastWorkout.set(w.user_id, w.workout_date);
    if (w.workout_date >= weekStart && w.workout_date <= weekEnd) {
      weekCount.set(w.user_id, (weekCount.get(w.user_id) || 0) + 1);
      weekWorkoutUser.set(w.id, w.user_id);
    }
  }

  // Volume da semana: soma das cargas das séries concluídas, como no push.
  const weekVolume = new Map<string, number>();
  const weekIds = [...weekWorkoutUser.keys()];
  for (let i = 0; i < weekIds.length; i += 200) {
    const chunk = weekIds.slice(i, i + 200);
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await supabase
        .from('exercise_sets')
        .select('workout_id, carga')
        .in('workout_id', chunk)
        .eq('completed', true)
        .not('carga', 'is', null)
        .order('id')
        .range(from, from + PAGE - 1);
      if (error) return json({ error: hidden('send-weekly-emails', error) }, 500);
      for (const s of (data || []) as SetRow[]) {
        const uid = weekWorkoutUser.get(s.workout_id);
        const carga = parseFloat(String(s.carga));
        if (uid && Number.isFinite(carga)) weekVolume.set(uid, (weekVolume.get(uid) || 0) + carga);
      }
      if (!data || data.length < PAGE) break;
    }
  }

  // Nutrição e peso da semana (opcional: se falhar, o resumo sai sem essa linha).
  const protein = new Map<string, { days: number; total: number; kcalDays: number; kcalTotal: number }>();
  const weightRows = new Map<string, { date: string; weight: number }[]>();
  const userIds = new Set(users.map((u) => u.id));
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from('protein_logs')
      .select('user_id, amount_g, kcal')
      .gte('log_date', weekStart).lte('log_date', weekEnd)
      .or('amount_g.gt.0,kcal.gt.0')
      .order('id')
      .range(from, from + PAGE - 1);
    if (error) { console.error('protein_logs error:', error.message); break; }
    for (const r of (data || []) as { user_id: string; amount_g: number; kcal: number | null }[]) {
      const cur = protein.get(r.user_id) || { days: 0, total: 0, kcalDays: 0, kcalTotal: 0 };
      if (r.amount_g > 0) { cur.days += 1; cur.total += r.amount_g; }
      if ((r.kcal ?? 0) > 0) { cur.kcalDays += 1; cur.kcalTotal += r.kcal!; }
      protein.set(r.user_id, cur);
    }
    if (!data || data.length < PAGE) break;
  }
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from('weight_logs')
      .select('user_id, weight, log_date')
      .gte('log_date', addDays(today, -35)).lte('log_date', weekEnd)
      .order('id')
      .range(from, from + PAGE - 1);
    if (error) { console.error('weight_logs error:', error.message); break; }
    for (const r of (data || []) as { user_id: string; weight: number | string; log_date: string }[]) {
      const w = Number(r.weight);
      if (!userIds.has(r.user_id) || !Number.isFinite(w)) continue;
      if (!weightRows.has(r.user_id)) weightRows.set(r.user_id, []);
      weightRows.get(r.user_id)!.push({ date: r.log_date, weight: w });
    }
    if (!data || data.length < PAGE) break;
  }
  // Último peso da semana menos o último peso anterior a ela (precisa dos dois).
  function weightDelta(uid: string): number | null {
    const rows = (weightRows.get(uid) || []).sort((a, b) => a.date.localeCompare(b.date));
    const inWeek = rows.filter((r) => r.date >= weekStart);
    const before = rows.filter((r) => r.date < weekStart);
    if (!inWeek.length || !before.length) return null;
    return inWeek[inWeek.length - 1].weight - before[before.length - 1].weight;
  }

  const state = await loadInactivityState();
  const runWeeks = await loadRunWeeks();
  const walkWeeks = await loadWalkWeeks();
  const rideWeeks = await loadRideWeeks();

  const env = { supabaseUrl: SUPABASE_URL, secret: linkSecret(SERVICE_ROLE_KEY) };
  const summaries: BulkEmailItem[] = [];
  const comebacks: BulkEmailItem[] = [];
  // Cópia no app (sino de avisos) do resumo e do convite pra voltar, por
  // posição em `summaries`/`comebacks`. A pesquisa de inatividade fica só no
  // e-mail: as respostas vão por link com token.
  const summaryInbox: { userId: string; item: InboxItem }[] = [];
  const comebackInbox: { userId: string; item: InboxItem }[] = [];
  const whys: { userId: string; pick: WhyEmail; item: BulkEmailItem }[] = [];
  let runSummaries = 0;
  for (const u of users) {
    // Quem está no módulo de corrida não treina musculação: nada de "volte a
    // treinar" nem pesquisa de inatividade (baseados em treinos). Recebe o
    // resumo da semana de corrida, se correu.
    if (isRunner(u.meta)) {
      const rw = runWeeks.get(u.id);
      if (!rw) continue;
      const goal = weeklyKmGoal(u.meta);
      summaries.push(await bulkEmailItem(u, (lang, name) => runWeeklySummaryEmail(lang, rw.meters, rw.runs, rw.prev, goal, name), env, 'resumo'));
      summaryInbox.push({ userId: u.id, item: inboxFromEmail('run_week', runWeeklySummaryEmail(langOf(u.meta), rw.meters, rw.runs, rw.prev, goal)) });
      runSummaries++;
      continue;
    }
    // Caminhada também não treina musculação: sem "volte a treinar". Recebe o
    // resumo da semana de caminhada, se caminhou.
    if (sportOf(u.meta) === 'caminhada') {
      const ww = walkWeeks.get(u.id);
      if (!ww) continue;
      summaries.push(await bulkEmailItem(u, (lang, name) => walkWeeklySummaryEmail(lang, ww.steps, ww.walks, ww.prev, name), env, 'resumo'));
      summaryInbox.push({ userId: u.id, item: inboxFromEmail('walk_week', walkWeeklySummaryEmail(langOf(u.meta), ww.steps, ww.walks, ww.prev)) });
      continue;
    }
    // Ciclismo, o mesmo: resumo da semana de pedal, se pedalou.
    if (sportOf(u.meta) === 'ciclismo') {
      const bw = rideWeeks.get(u.id);
      if (!bw) continue;
      summaries.push(await bulkEmailItem(u, (lang, name) => bikeWeeklySummaryEmail(lang, bw.meters, bw.rides, bw.prev, name), env, 'resumo'));
      summaryInbox.push({ userId: u.id, item: inboxFromEmail('bike_week', bikeWeeklySummaryEmail(langOf(u.meta), bw.meters, bw.rides, bw.prev)) });
      continue;
    }
    if (!usesGym(u.meta)) continue;
    const count = weekCount.get(u.id) || 0;
    const st = state?.get(u.id);
    const pick = weeklyEmailFor({
      weekCount: count,
      // O estado do banco enxerga o histórico inteiro; a consulta acima, só as últimas semanas.
      lastWorkoutDate: st?.lastWorkoutDate ?? lastWorkout.get(u.id) ?? null,
      createdDate: nowInSaoPaulo(new Date(u.createdAt)).date,
      today,
      activity: st,
    });
    if (!pick) continue;
    if (pick.kind === 'summary') {
      const goal = Number(u.meta.weeklyGoal) > 0 ? Number(u.meta.weeklyGoal) : DEFAULT_WEEKLY_GOAL;
      const volume = Math.round(weekVolume.get(u.id) || 0);
      const p = protein.get(u.id);
      const extras = {
        proteinDays: p?.days,
        proteinAvg: p?.days ? p.total / p.days : 0,
        kcalDays: p?.kcalDays,
        kcalAvg: p?.kcalDays ? p.kcalTotal / p.kcalDays : 0,
        weightDelta: weightDelta(u.id),
      };
      summaries.push(await bulkEmailItem(u, (lang, name) => weeklySummaryEmail(lang, count, goal, volume, extras, name), env, 'resumo'));
      summaryInbox.push({ userId: u.id, item: inboxFromEmail('weekly_summary', weeklySummaryEmail(langOf(u.meta), count, goal, volume, extras)) });
    } else if (pick.kind === 'comeback') {
      comebacks.push(await bulkEmailItem(u, (lang, name) => comebackEmail(lang, pick.days, pick.neverTrained, name), env, 'volta'));
      comebackInbox.push({ userId: u.id, item: inboxFromEmail('comeback', comebackEmail(langOf(u.meta), pick.days, pick.neverTrained)) });
    } else {
      const token = await surveyToken(u.id, linkSecret(SERVICE_ROLE_KEY));
      const item = await bulkEmailItem(u, (lang, name) => inactivityEmail(lang, pick, (reason) => surveyLink(token, reason), name), env, 'pesquisa');
      whys.push({ userId: u.id, pick, item });
    }
  }

  // Resumo primeiro e pesquisa por último (de quem parou há menos tempo pra
  // quem parou há mais): se o teto do Gmail cortar alguém, que seja quem está
  // parado há mais tempo. Quem ficou de fora da pesquisa recebe na segunda seguinte.
  whys.sort((a, b) => a.pick.days - b.pick.days);
  const queue = [...summaries, ...comebacks, ...whys.map((w) => w.item)];
  const counts = {
    summary: summaries.length,
    runSummary: runSummaries,
    comeback: comebacks.length,
    whyAbsent: whys.filter((w) => w.pick.segment === 'absent').length,
    whyIdle: whys.filter((w) => w.pick.segment === 'idle').length,
  };
  if (dry) return json({ dry: true, ...counts, wouldSend: Math.min(queue.length, MAX_BULK_EMAILS) });
  if (queue.length > MAX_BULK_EMAILS) {
    console.error(`send-weekly-emails: ${queue.length} destinatários, enviando só ${MAX_BULK_EMAILS} (limite diário do Gmail)`);
  }
  const firstWhy = summaries.length + comebacks.length;
  const recipients = [...summaryInbox, ...comebackInbox, ...whys].map((r) => r.userId);
  const inboxRows: { userId: string; item: InboxItem }[] = [];
  const sent = await sendEmailBatch(queue.slice(0, MAX_BULK_EMAILS), undefined, async (index) => {
    if (index < summaries.length) inboxRows.push(summaryInbox[index]);
    else if (index < firstWhy) inboxRows.push(comebackInbox[index - summaries.length]);
    if (index < firstWhy) return;
    // É este registro que impede a pesquisa de sair de novo na semana seguinte:
    // grava na hora, para não se perder se a função for interrompida no meio.
    const { userId, pick } = whys[index - firstWhy];
    const { error } = await supabase.from('inactivity_surveys')
      .insert({ user_id: userId, segment: pick.segment, days_inactive: pick.days, never_trained: pick.neverTrained });
    if (error) console.error('inactivity_surveys insert error:', error.message);
  }, async (index, send) => (await sendOnce(supabase, `semanal:${today}`, recipients[index], send)) === 'sent');

  // Quem recebeu o e-mail vê o mesmo aviso no app (melhor esforço).
  const byUser = new Map(inboxRows.map((r) => [r.userId, r.item]));
  if (byUser.size) await saveInbox(supabase, [...byUser.keys()], (userId) => byUser.get(userId)!);

  return json({ ...counts, sent });
});
