// Edge Function que roda a cada minuto (via pg_cron) e envia notificações Web
// Push para os usuários inscritos, mesmo com o app/navegador fechado. Espelha a
// lógica de lembrete de água que hoje roda só no navegador
// (app-react/src/components/ReminderScheduler.jsx), mas consultando o estado
// real salvo no banco (water_logs) em vez de localStorage.
//
// Também cobre os lembretes de nutrição (refeição sem registro, proteína abaixo
// da meta, resumo semanal — regras em _shared/nutritionReminders.ts) e
// notificações "inteligentes" que dependem de histórico salvo no
// banco (streak em risco, inatividade, resumo semanal, follow-up de desconforto)
// — essas são só server-side, de propósito: rodar a mesma checagem no
// ReminderScheduler.jsx do navegador geraria notificação duplicada no minuto
// exato em que os dois baterem o mesmo horário.
import { createClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';
import { isFcmEndpoint, sendFcm } from '../_shared/fcm.ts';
import { isAuthorizedCronRequest } from '../_shared/cronAuth.ts';
import { langOf } from '../_shared/lang.ts';
import { usesGym } from '../_shared/sport.ts';
import { fetchAll, fetchAllIn } from '../_shared/paginate.ts';
import {
  discomfortFollowupText, inactivityText, streakRiskText, waterText, weeklySummaryText, weightUpdateText,
} from '../_shared/reminderTexts.ts';
import { WATER_REMINDER_TIMES, readWaterPrefs, shouldRemindWater } from '../_shared/waterReminders.ts';
import { levelAllows, notifyLevelOf } from '../_shared/notifyLevel.ts';
import { isQuietHour, readQuiet } from '../_shared/quietHours.ts';
import {
  DIARY_LOOKBACK_DAYS, MEAL_REMINDERS, NUTRITION_SUMMARY_TIME, PROTEIN_GAP_TIME,
  mealText, nutritionSummaryText, shouldRemindMeal, proteinGap, proteinGapText, proteinGoal, summarizeWeek,
} from '../_shared/nutritionReminders.ts';
import { breathReminderAt, breathText, sleepLogReminderAt, sleepLogText, sleepReminderAt, sleepText } from '../_shared/wellbeingReminders.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const VAPID_PUBLIC_KEY = Deno.env.get('VAPID_PUBLIC_KEY')!;
const VAPID_PRIVATE_KEY = Deno.env.get('VAPID_PRIVATE_KEY')!;
const CRON_SECRET = Deno.env.get('CRON_SECRET');

webpush.setVapidDetails('mailto:contato.eafit@gmail.com', VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);

const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);

// Os horários da água e a janela/ritmo escolhidos pela pessoa vêm de _shared/waterReminders.ts,
// duplicado de propósito em app-react/src/lib/waterPlus.js (Deno e Vite não compartilham módulos).
const DEFAULT_MACRO_AGUA = 3.5;
const DEFAULT_WEEKLY_GOAL = 5;

const STREAK_RISK_TIME = '20:00';
const STREAK_RISK_MIN = 3;
const INACTIVITY_TIME = '09:00';
const INACTIVITY_MIN_GAP = 2;
const INACTIVITY_MAX_GAP = 14; // acima disso, para de insistir com quem sumiu há muito tempo
const WEEKLY_SUMMARY_TIME = '08:00'; // só às segundas-feiras
const DISCOMFORT_FOLLOWUP_TIME = '09:00'; // mesmo slot de INACTIVITY_TIME, evita mais uma query a cada minuto
const DISCOMFORT_FOLLOWUP_WINDOW_START = 4; // dias atrás
const DISCOMFORT_FOLLOWUP_WINDOW_END = 3; // dias atrás — janela de 2 dias cobre falha de execução num dia exato sem precisar de estado
const HISTORY_LOOKBACK_DAYS = 39; // cobre o badge de streak de 30 dias + a semana do resumo

// Ausente em user_metadata = ligado (opt-out) — usuários que já tinham o switch mestre
// ligado antes dessas preferências existirem continuam recebendo os novos tipos.
// Central de notificações (notifyLevel): o nível decide; "tudo" é tudo.
function isNotifyEnabled(meta: Record<string, unknown>, key: string) {
  return levelAllows(notifyLevelOf(meta), key);
}

// Horário de Brasília, igual ao que o navegador do usuário usa (new Date()
// local) — o cron do Postgres roda em UTC, então convertemos explicitamente.
function nowInSaoPaulo() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hour12: false,
  }).formatToParts(new Date());
  const get = (type: string) => parts.find(p => p.type === type)?.value;
  return { date: `${get('year')}-${get('month')}-${get('day')}`, time: `${get('hour')}:${get('minute')}` };
}

// Constrói a data a partir só dos componentes ano/mês/dia (sem hora), pra day-of-week
// e diferença de dias não dependerem do timezone do runtime do Deno.
function parseDateOnly(dateStr: string) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function addDays(dateStr: string, days: number) {
  const d = parseDateOnly(dateStr);
  d.setDate(d.getDate() + days);
  return d.toISOString().split('T')[0];
}

function daysBetween(fromStr: string, toStr: string) {
  return Math.round((parseDateOnly(toStr).getTime() - parseDateOnly(fromStr).getTime()) / 86400000);
}

// Porta de app-react/src/lib/utils.js:calcStreak, mas com a data de referência sendo
// ontem em vez de hoje — usado só quando o usuário ainda não treinou hoje, pra saber
// se ele tem uma sequência ativa que está prestes a quebrar.
function calcStreakEndingYesterday(dates: string[], todayStr: string) {
  const unique = [...new Set(dates)].sort().reverse();
  let streak = 0;
  let prev = addDays(todayStr, -1);
  for (const d of unique) {
    const diff = daysBetween(d, prev);
    if (diff <= 1) { streak++; prev = d; } else break;
  }
  return streak;
}

function daysSinceLastWorkout(dates: string[], todayStr: string) {
  if (!dates.length) return null;
  const mostRecent = [...dates].sort().reverse()[0];
  return daysBetween(mostRecent, todayStr);
}

Deno.serve(async (req) => {
  if (!isAuthorizedCronRequest(req, CRON_SECRET)) return new Response('Unauthorized', { status: 401 });

  const { date, time } = nowInSaoPaulo();
  const dow = parseDateOnly(date).getDay(); // 0=domingo .. 1=segunda .. 6=sábado

  const { data: subs, error: subsErr } = await fetchAll((from, to) =>
    supabase.from('push_subscriptions').select('*').order('id').range(from, to));
  if (subsErr) return new Response(JSON.stringify({ error: subsErr.message }), { status: 500 });
  if (!subs || subs.length === 0) {
    return new Response(JSON.stringify({ sent: 0 }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }

  const userIds = [...new Set(subs.map((s) => s.user_id))];
  let sent = 0;

  // Um único fetch paginado de todos os usuários em vez de uma chamada admin
  // por usuário por minuto (evita rate limit do GoTrue com mais usuários).
  const metaById = new Map();
  for (let page = 1; ; page++) {
    const { data: usersPage, error: usersErr } = await supabase.auth.admin.listUsers({ page, perPage: 1000 });
    if (usersErr) return new Response(JSON.stringify({ error: usersErr.message }), { status: 500 });
    for (const u of usersPage.users) metaById.set(u.id, u.user_metadata || {});
    if (usersPage.users.length < 1000) break;
  }

  // Streak em risco / inatividade / resumo semanal só rodam nos horários exatos
  // configurados acima — nos outros 59 minutos da hora, nenhuma query extra roda.
  const isStreakRiskSlot = time === STREAK_RISK_TIME;
  const isInactivitySlot = time === INACTIVITY_TIME;
  const isWeeklySummarySlot = dow === 1 && time === WEEKLY_SUMMARY_TIME;
  const isDiscomfortFollowupSlot = time === DISCOMFORT_FOLLOWUP_TIME;
  const mealSlot = MEAL_REMINDERS.find((m) => m.time === time);
  const isProteinGapSlot = time === PROTEIN_GAP_TIME;
  const isNutritionSummarySlot = dow === 1 && time === NUTRITION_SUMMARY_TIME;

  const historyByUser = new Map();
  const weeklyCountByUser = new Map();
  const weeklyVolumeByUser = new Map();
  const discomfortByUser = new Map();
  const diaryDaysByUser = new Map(); // dias distintos com registro nos últimos 7 (sem hoje)
  const mealLoggedToday = new Set(); // quem já registrou a refeição do horário
  const mealDaysByUser = new Map(); // dias com essa refeição nos últimos 7 (sem hoje)
  const proteinTodayByUser = new Map();
  const lastWeekProteinByUser = new Map();

  if (mealSlot) {
    const { data: entries, error: entriesErr } = await fetchAllIn(userIds, (ids, from, to) => supabase
      .from('nutrition_entries')
      .select('user_id, log_date, meal')
      .in('user_id', ids)
      .gte('log_date', addDays(date, -DIARY_LOOKBACK_DAYS))
      .order('id').range(from, to));
    if (entriesErr) return new Response(JSON.stringify({ error: entriesErr.message }), { status: 500 });

    const daysByUser = new Map();
    const mealDaySets = new Map();
    for (const e of entries || []) {
      if (e.log_date === date) {
        if (e.meal === mealSlot.meal) mealLoggedToday.add(e.user_id);
        continue;
      }
      if (!daysByUser.has(e.user_id)) daysByUser.set(e.user_id, new Set());
      daysByUser.get(e.user_id).add(e.log_date);
      if (e.meal === mealSlot.meal) {
        if (!mealDaySets.has(e.user_id)) mealDaySets.set(e.user_id, new Set());
        mealDaySets.get(e.user_id).add(e.log_date);
      }
    }
    for (const [uid, days] of daysByUser) diaryDaysByUser.set(uid, days.size);
    for (const [uid, days] of mealDaySets) mealDaysByUser.set(uid, days.size);
  }

  if (isProteinGapSlot || isNutritionSummarySlot) {
    const { data: logs, error: logsErr } = await fetchAllIn(userIds, (ids, from, to) => supabase
      .from('protein_logs')
      .select('user_id, log_date, amount_g, kcal')
      .in('user_id', ids)
      .gte('log_date', isNutritionSummarySlot ? addDays(date, -7) : date)
      .order('id').range(from, to));
    if (logsErr) return new Response(JSON.stringify({ error: logsErr.message }), { status: 500 });

    for (const l of logs || []) {
      if (l.log_date === date) proteinTodayByUser.set(l.user_id, l.amount_g || 0);
      else {
        if (!lastWeekProteinByUser.has(l.user_id)) lastWeekProteinByUser.set(l.user_id, []);
        lastWeekProteinByUser.get(l.user_id).push({ protein: l.amount_g || 0, kcal: l.kcal || 0 });
      }
    }
  }

  if (isStreakRiskSlot || isInactivitySlot || isWeeklySummarySlot) {
    const historyStart = addDays(date, -HISTORY_LOOKBACK_DAYS);
    const { data: history, error: historyErr } = await fetchAllIn(userIds, (ids, from, to) => supabase
      .from('workouts')
      .select('id, user_id, workout_date')
      .in('user_id', ids)
      .eq('completed', true)
      .gte('workout_date', historyStart)
      .order('id').range(from, to));
    if (historyErr) return new Response(JSON.stringify({ error: historyErr.message }), { status: 500 });

    for (const w of history || []) {
      if (!historyByUser.has(w.user_id)) historyByUser.set(w.user_id, []);
      historyByUser.get(w.user_id).push(w.workout_date);
    }

    if (isWeeklySummarySlot) {
      const lastWeekMonday = addDays(date, -7);
      const lastWeekSunday = addDays(date, -1);
      const lastWeekWorkouts = (history || []).filter(
        (w) => w.workout_date >= lastWeekMonday && w.workout_date <= lastWeekSunday
      );
      userIds.forEach((id) => { weeklyCountByUser.set(id, 0); weeklyVolumeByUser.set(id, 0); });
      lastWeekWorkouts.forEach((w) => weeklyCountByUser.set(w.user_id, (weeklyCountByUser.get(w.user_id) || 0) + 1));

      const workoutIdToUser = new Map(lastWeekWorkouts.map((w) => [w.id, w.user_id]));
      const lastWeekIds = lastWeekWorkouts.map((w) => w.id);
      if (lastWeekIds.length > 0) {
        const { data: sets, error: setsErr } = await fetchAllIn(lastWeekIds, (ids, from, to) => supabase
          .from('exercise_sets')
          .select('workout_id, carga')
          .in('workout_id', ids)
          .eq('completed', true)
          .not('carga', 'is', null)
          .order('id').range(from, to));
        if (setsErr) return new Response(JSON.stringify({ error: setsErr.message }), { status: 500 });
        (sets || []).forEach((s) => {
          const uid = workoutIdToUser.get(s.workout_id);
          const carga = parseFloat(s.carga);
          if (uid && Number.isFinite(carga)) weeklyVolumeByUser.set(uid, (weeklyVolumeByUser.get(uid) || 0) + carga);
        });
      }
    }
  }

  if (isDiscomfortFollowupSlot) {
    const windowStart = addDays(date, -DISCOMFORT_FOLLOWUP_WINDOW_START);
    const windowEnd = addDays(date, -DISCOMFORT_FOLLOWUP_WINDOW_END);
    const { data: discomfort, error: discomfortErr } = await fetchAllIn(userIds, (ids, from, to) => supabase
      .from('exercise_discomfort')
      .select('id, user_id, exercise_name, log_date, severity')
      .in('user_id', ids)
      .in('severity', ['forte', 'lesao'])
      .gte('log_date', windowStart)
      .lte('log_date', windowEnd)
      .order('id').range(from, to));
    if (discomfortErr) return new Response(JSON.stringify({ error: discomfortErr.message }), { status: 500 });

    for (const d of discomfort || []) {
      if (!discomfortByUser.has(d.user_id)) discomfortByUser.set(d.user_id, []);
      discomfortByUser.get(d.user_id).push(d);
    }
  }

  // Respiração: quem tem o lembrete agora e já respirou hoje não recebe.
  const breathDueIds = userIds.filter((id) => breathReminderAt(metaById.get(id)) === time);
  const breathedToday = new Set();
  if (breathDueIds.length) {
    const { data: sessions, error: breathErr } = await fetchAllIn(breathDueIds, (ids, from, to) => supabase
      .from('breathing_sessions')
      .select('user_id')
      .in('user_id', ids)
      .eq('session_date', date)
      .order('id').range(from, to));
    if (breathErr) console.error('breathing_sessions:', breathErr.message);
    for (const s of sessions || []) breathedToday.add(s.user_id);
  }

  // Registro do sono: quem tem o aviso agora e já registrou a noite hoje não recebe.
  const sleepLogDueIds = userIds.filter((id) => sleepLogReminderAt(metaById.get(id)) === time);
  const sleptLogged = new Set();
  if (sleepLogDueIds.length) {
    const { data: nights, error: sleepErr } = await fetchAllIn(sleepLogDueIds, (ids, from, to) => supabase
      .from('sleep_logs')
      .select('user_id')
      .in('user_id', ids)
      .eq('sleep_date', date)
      .order('id').range(from, to));
    if (sleepErr) console.error('sleep_logs:', sleepErr.message);
    for (const n of nights || []) sleptLogged.add(n.user_id);
  }

  for (const userId of userIds) {
    const meta = metaById.get(userId) || {};
    // Quem está no módulo de corrida ou de caminhada não tem água, nutrição nem treino
    // no app: os avisos dele vêm de send-engagement (regras do esporte) e do e-mail semanal.
    if (!usesGym(meta)) continue;
    const macroAgua = Number(meta.macroAgua) > 0 ? Number(meta.macroAgua) : DEFAULT_MACRO_AGUA;
    const userSubs = subs.filter((s) => s.user_id === userId);
    const lang = langOf(meta);

    async function deliver(list: { title: string; body: string; tag: string }[]) {
      for (const payload of list) {
        for (const sub of userSubs) {
          // App Android: token FCM guardado como 'fcm:<token>' (ver _shared/fcm.ts).
          if (isFcmEndpoint(sub.endpoint)) {
            const result = await sendFcm(sub.endpoint, { title: payload.title, body: payload.body, tag: payload.tag });
            if (result === 'sent') sent++;
            else if (result === 'stale') await supabase.rpc('push_drop_stale', { p_endpoints: [sub.endpoint] });
            continue;
          }
          try {
            await webpush.sendNotification(
              { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
              JSON.stringify({ title: payload.title, body: payload.body, tag: payload.tag })
            );
            sent++;
          } catch (err) {
            const status = (err as { statusCode?: number }).statusCode;
            if (status === 404 || status === 410) {
              await supabase.rpc('push_drop_stale', { p_endpoints: [sub.endpoint] });
            } else {
              console.error('sendNotification error:', err);
            }
          }
        }
      }
    }

    // Sono e respiração: horários escolhidos pela pessoa (Perfil → Notificações), então
    // saem mesmo no horário silencioso e no modo pausa. O app só agenda no aparelho
    // quem não tem push (ver app-react/src/components/ReminderScheduler.jsx).
    const wellbeing = [];
    // Primeiro aviso do dia: registrar a noite de sono (sai antes dos demais do mesmo minuto).
    if (time === sleepLogReminderAt(meta) && isNotifyEnabled(meta, 'notifySleep') && !sleptLogged.has(userId)) {
      wellbeing.push({ ...sleepLogText(lang), tag: `sleep-log-${date}` });
    }
    if (time === sleepReminderAt(meta) && isNotifyEnabled(meta, 'notifySleep')) {
      wellbeing.push({ ...sleepText(lang), tag: `sleep-${date}` });
    }
    if (time === breathReminderAt(meta) && isNotifyEnabled(meta, 'notifyBreathing') && !breathedToday.has(userId)) {
      wellbeing.push({ ...breathText(lang), tag: `breath-${date}` });
    }
    await deliver(wellbeing);

    // Horário silencioso da pessoa (Perfil → Notificações): nenhum outro lembrete sai agora.
    if (isQuietHour(readQuiet(meta), Number(time.slice(0, 2)))) continue;

    const payloads = [];

    if (WATER_REMINDER_TIMES.includes(time) && isNotifyEnabled(meta, 'notifyWater')) {
      const { data: waterLog } = await supabase
        .from('water_logs')
        .select('amount_ml')
        .eq('user_id', userId).eq('log_date', date)
        .maybeSingle();
      const currentMl = waterLog?.amount_ml || 0;
      const goalMl = macroAgua * 1000;
      if (shouldRemindWater(time, currentMl, goalMl, readWaterPrefs(meta))) {
        payloads.push({ ...waterText(lang, currentMl, goalMl), tag: `water-${date}-${time}` });
      }
    }

    if (mealSlot && isNotifyEnabled(meta, 'notifyMeals') && shouldRemindMeal(
      mealSlot.meal, diaryDaysByUser.get(userId) || 0, mealDaysByUser.get(userId) || 0, mealLoggedToday.has(userId),
    )) {
      payloads.push({ ...mealText(lang, mealSlot.meal), tag: `meal-${date}-${mealSlot.meal}` });
    }

    if (isProteinGapSlot && isNotifyEnabled(meta, 'notifyProteinGoal')) {
      const goal = proteinGoal(meta);
      const left = proteinGap(goal, proteinTodayByUser.get(userId) || 0);
      if (left !== null && goal) payloads.push({ ...proteinGapText(lang, left, goal), tag: `protein-gap-${date}` });
    }

    if (isNutritionSummarySlot && isNotifyEnabled(meta, 'notifyNutritionSummary')) {
      const week = summarizeWeek(lastWeekProteinByUser.get(userId) || [], proteinGoal(meta));
      if (week) payloads.push({ ...nutritionSummaryText(lang, week), tag: `nutrition-week-${date}` });
    }

    if (isStreakRiskSlot && isNotifyEnabled(meta, 'notifyStreakRisk')) {
      const dates = historyByUser.get(userId) || [];
      if (!dates.includes(date)) {
        const streak = calcStreakEndingYesterday(dates, date);
        if (streak >= STREAK_RISK_MIN) {
          payloads.push({ ...streakRiskText(lang, streak), tag: `streak-risk-${date}` });
        }
      }
    }

    if (isInactivitySlot && isNotifyEnabled(meta, 'notifyInactivity')) {
      const dates = historyByUser.get(userId) || [];
      const gap = daysSinceLastWorkout(dates, date);
      if (gap !== null && gap >= INACTIVITY_MIN_GAP && gap <= INACTIVITY_MAX_GAP) {
        payloads.push({ ...inactivityText(lang, gap), tag: `inactivity-${date}` });
      }
    }

    if (isWeeklySummarySlot && isNotifyEnabled(meta, 'notifyWeeklySummary')) {
      const count = weeklyCountByUser.get(userId) || 0;
      const volume = Math.round(weeklyVolumeByUser.get(userId) || 0);
      const goal = Number(meta.weeklyGoal) > 0 ? Number(meta.weeklyGoal) : DEFAULT_WEEKLY_GOAL;
      payloads.push({ ...weeklySummaryText(lang, count, goal, volume), tag: `weekly-summary-${date}` });
    }

    if (isWeeklySummarySlot && isNotifyEnabled(meta, 'notifyWeightUpdate')) {
      const { data: weightLog } = await supabase
        .from('weight_logs')
        .select('id')
        .eq('user_id', userId).eq('log_date', date)
        .maybeSingle();
      if (!weightLog) {
        payloads.push({ ...weightUpdateText(lang), tag: `weight-update-${date}` });
      }
    }

    if (isDiscomfortFollowupSlot && isNotifyEnabled(meta, 'notifyDiscomfortFollowup')) {
      for (const d of discomfortByUser.get(userId) || []) {
        payloads.push({ ...discomfortFollowupText(lang, d.severity, d.exercise_name), tag: `discomfort-followup-${d.id}` });
      }
    }

    // Modo pausa (user_metadata.pausedUntil, 'YYYY-MM-DD' inclusive): é pausa
    // de treino, então água e nutrição continuam; sequência, inatividade,
    // resumo de treino etc. ficam quietos.
    const paused = typeof meta.pausedUntil === 'string' && meta.pausedUntil >= date;
    const NUTRITION_TAGS = ['water-', 'meal-', 'protein-gap-', 'nutrition-week-'];
    const toSend = paused ? payloads.filter((p) => NUTRITION_TAGS.some((t) => String(p.tag).startsWith(t))) : payloads;

    await deliver(toSend);
  }

  return new Response(JSON.stringify({ sent }), { status: 200, headers: { 'Content-Type': 'application/json' } });
});
