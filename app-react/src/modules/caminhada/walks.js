import { db } from '../../lib/supabase';
import { t, decimal } from '../../lib/i18n';
import { cleanRoute, applyZones } from '../corrida/route';

// Caminhadas do EAFIT Walk (tabela public.walks): salvar, listar, apagar e as
// contas de meta, sequência e evolução. O registro é manual ou vem da
// caminhada ao vivo (liveWalk.js). Os passos do dia inteiro vêm do Health Connect,
// lidos no aparelho (useDeviceSteps.js), e entram nas contas pelo parâmetro `device`.

export const WALK_SAVED_EVENT = 'eafit:walk-saved';
export const WEEKLY_GOAL_MIN = 150; // meta semanal padrão (recomendação da OMS: 150 min)
export const DEFAULT_STEP_GOAL = 8000;
export const DAY_MIN_GOAL = 30; // 30 min caminhando também fecha o dia
export const STEP_GOAL_KEY = 'eafit_walk_step_goal';
export const WALK_AUTOPAUSE_KEY = 'eafit_walk_autopause';
export const WALK_VOICE_KEY = 'eafit_walk_voice';
export const STRIDE_M = 0.75; // passada média: estima passos quando só a distância foi informada

const COLUMNS = 'id, client_id, walk_date, duration_s, distance_m, steps, notes, source, visibility, created_at, route';

// ---- formatação ------------------------------------------------------------

export const formatKm = meters => decimal((Math.max(0, meters || 0) / 1000).toFixed(2));
export const formatSteps = n => Math.max(0, Math.round(n || 0)).toLocaleString('pt-BR');

export function formatDuration(totalSeconds) {
  const s = Math.max(0, Math.round(totalSeconds || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h ? `${h}h${String(m).padStart(2, '0')}` : `${m} min`;
}

// ---- meta diária (guardada no aparelho) -------------------------------------

export function readStepGoal() {
  try {
    const n = Number(localStorage.getItem(STEP_GOAL_KEY));
    return n >= 1000 && n <= 50000 ? Math.round(n) : DEFAULT_STEP_GOAL;
  } catch { return DEFAULT_STEP_GOAL; }
}

export function writeStepGoal(n) {
  const goal = Math.round(Number(n));
  if (!(goal >= 1000 && goal <= 50000)) return false;
  try { localStorage.setItem(STEP_GOAL_KEY, String(goal)); } catch { /* sem storage */ }
  return true;
}

// ---- datas (YYYY-MM-DD, sempre ao meio-dia para fugir de fuso/horário de verão) ----

const noon = dateStr => new Date(`${dateStr}T12:00:00`);
export function toDay(d) {
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
}
export function addDays(dateStr, n) {
  const d = noon(dateStr);
  d.setDate(d.getDate() + n);
  return toDay(d);
}
// Segunda-feira da semana de uma data.
export function mondayOf(dateStr) {
  return addDays(dateStr, -((noon(dateStr).getDay() + 6) % 7));
}
// 0 = segunda … 6 = domingo.
export const weekdayIndex = dateStr => (noon(dateStr).getDay() + 6) % 7;

// ---- contas -----------------------------------------------------------------

// Passos de uma caminhada; sem contador, estima pela distância.
export const walkSteps = w => (w.steps ?? Math.round((w.distance_m || 0) / STRIDE_M));

// Totais de cada dia: Map 'YYYY-MM-DD' -> { min, steps, meters, count }.
// `device` ({ 'YYYY-MM-DD': passos }) é a contagem do celular no dia todo: já
// inclui as caminhadas gravadas, então vale o maior dos dois e nunca a soma.
export function dayTotals(walks, device = null) {
  const map = new Map();
  for (const w of walks || []) {
    const cur = map.get(w.walk_date) || { min: 0, steps: 0, meters: 0, count: 0 };
    cur.min += Math.round(w.duration_s / 60);
    cur.steps += walkSteps(w);
    cur.meters += w.distance_m || 0;
    cur.count += 1;
    map.set(w.walk_date, cur);
  }
  for (const [date, steps] of Object.entries(device || {})) {
    const cur = map.get(date) || { min: 0, steps: 0, meters: 0, count: 0 };
    if (steps > cur.steps) map.set(date, { ...cur, steps });
  }
  return map;
}

export const dayMet = (tot, stepGoal = DEFAULT_STEP_GOAL) => !!tot && (tot.steps >= stepGoal || tot.min >= DAY_MIN_GOAL);

// Dias seguidos batendo a meta. Hoje ainda em aberto não quebra a sequência:
// a contagem começa em ontem até a pessoa fechar o dia. Dia coberto pelo modo
// pausa (`paused`, um Set de datas, lib/pause.js) não conta nem quebra.
export function walkStreak(walks, today, stepGoal = DEFAULT_STEP_GOAL, paused = new Set(), device = null) {
  const totals = dayTotals(walks, device);
  let day = dayMet(totals.get(today), stepGoal) ? today : addDays(today, -1);
  let streak = 0;
  for (;;) {
    if (dayMet(totals.get(day), stepGoal)) streak += 1;
    else if (!paused.has(day)) break;
    day = addDays(day, -1);
  }
  return streak;
}

export function bestStreak(walks, stepGoal = DEFAULT_STEP_GOAL, paused = new Set(), device = null) {
  const totals = dayTotals(walks, device);
  const days = [...totals.keys()].filter(d => dayMet(totals.get(d), stepGoal)).sort();
  // Só pausas entre dois dias batidos emendam a sequência.
  const bridged = (from, to) => {
    for (let d = addDays(from, 1); d < to; d = addDays(d, 1)) if (!paused.has(d)) return false;
    return true;
  };
  let best = 0, run = 0, prev = null;
  for (const d of days) {
    run = prev && bridged(prev, d) ? run + 1 : 1;
    best = Math.max(best, run);
    prev = d;
  }
  return best;
}

// Os 7 dias da semana de `today` (segunda → domingo) para a trilha do Início.
// state: 'done' (meta batida) | 'missed' | 'paused' (modo pausa) | 'today' | 'future'.
export function weekTrail(walks, today, stepGoal = DEFAULT_STEP_GOAL, paused = new Set(), device = null) {
  const totals = dayTotals(walks, device);
  const monday = mondayOf(today);
  return Array.from({ length: 7 }, (_, i) => {
    const date = addDays(monday, i);
    const tot = totals.get(date);
    const met = dayMet(tot, stepGoal);
    const state = date === today ? 'today' : date > today ? 'future' : met ? 'done' : paused.has(date) ? 'paused' : 'missed';
    return { date, state, met, steps: tot?.steps || 0 };
  });
}

// Totais da semana de `today`: minutos, distância, passos e % da meta semanal.
export function weekSummary(walks, today, goalMin = WEEKLY_GOAL_MIN) {
  const monday = mondayOf(today);
  const days = Array(7).fill(0);
  let seconds = 0, meters = 0, steps = 0, count = 0;
  for (const w of walks || []) {
    if (mondayOf(w.walk_date) !== monday) continue;
    days[weekdayIndex(w.walk_date)] += Math.round(w.duration_s / 60);
    seconds += w.duration_s;
    meters += w.distance_m || 0;
    steps += walkSteps(w);
    count += 1;
  }
  const minutes = Math.round(seconds / 60);
  return { count, minutes, meters, steps, days, goalMin, pct: Math.min(100, Math.round((minutes / goalMin) * 100)) };
}

// Evolução: média diária de passos nas últimas 4 semanas (28 dias, contando os
// dias parados), a variação sobre as 4 anteriores, a média de cada semana e o
// dia da semana mais forte. `bestWeekday` é null sem nenhuma caminhada.
export function evolution(walks, today, device = null) {
  const totals = dayTotals(walks, device);
  const stepsOn = d => totals.get(d)?.steps || 0;
  const sum = (from, n) => Array.from({ length: n }, (_, i) => stepsOn(addDays(from, i))).reduce((a, b) => a + b, 0);
  const start = addDays(today, -27);
  const weeks = [0, 1, 2, 3].map(i => Math.round(sum(addDays(start, i * 7), 7) / 7));
  const avg = Math.round(sum(start, 28) / 28);
  const prev = sum(addDays(start, -28), 28) / 28;
  const deltaPct = prev > 0 ? Math.round(((avg - prev) / prev) * 100) : null;
  const byWeekday = Array(7).fill(0);
  for (const [d, tot] of totals) byWeekday[weekdayIndex(d)] += tot.steps;
  const top = Math.max(...byWeekday);
  return { avg, weeks, deltaPct, bestWeekday: top > 0 ? byWeekday.indexOf(top) : null };
}

// ---- formulário -------------------------------------------------------------

// Valida o formulário e monta a linha; devolve { error } quando algo não fecha.
export function manualWalk({ date, minutes, km = '', steps = '', notes = '' }, random = Math.random) {
  const min = Math.round(Number(String(minutes).replace(',', '.')));
  if (!date) return { error: t('Informe a data.') };
  if (!(min >= 1 && min <= 1440)) return { error: t('Informe a duração em minutos (1 a 1440).') };
  const kmNum = km === '' ? 0 : Number(String(km).replace(',', '.'));
  if (!(kmNum >= 0 && kmNum <= 200)) return { error: t('Distância inválida (0 a 200 km).') };
  const stepsNum = steps === '' ? null : Math.round(Number(steps));
  if (stepsNum !== null && !(stepsNum >= 0 && stepsNum <= 200000)) return { error: t('Passos inválidos.') };
  return {
    walk: {
      client_id: `w${Date.now().toString(36)}${random().toString(36).slice(2, 8)}`,
      walk_date: date,
      duration_s: min * 60,
      distance_m: Math.round(kmNum * 1000),
      steps: stepsNum,
      notes: notes.trim().slice(0, 500) || null,
      source: 'manual',
      visibility: 'amigos',
    },
  };
}

// Edição de uma caminhada salva: mesma validação do registro à mão. Percurso e
// origem não mudam; sem mexer nos minutos, os segundos medidos ficam como estão.
export function editedWalk(walk, form) {
  const { walk: row, error } = manualWalk(form);
  if (error) return { error };
  const sameMinutes = Math.round(walk.duration_s / 60) * 60 === row.duration_s;
  return {
    patch: {
      walk_date: row.walk_date,
      duration_s: sameMinutes ? walk.duration_s : row.duration_s,
      distance_m: row.distance_m,
      steps: row.steps,
      notes: row.notes,
      visibility: form.visibility === 'privado' ? 'privado' : 'amigos',
    },
  };
}

// ---- servidor ---------------------------------------------------------------

export async function saveWalk(userId, walk) {
  const { data, error } = await db
    .from('walks')
    .upsert({ ...walk, user_id: userId }, { onConflict: 'user_id,client_id' })
    .select(COLUMNS)
    .single();
  if (error) throw error;
  window.dispatchEvent(new Event(WALK_SAVED_EVENT));
  return { ...data, route: cleanRoute(data.route) };
}

export async function updateWalk(userId, id, patch) {
  const { error } = await db.from('walks').update(patch).eq('id', id).eq('user_id', userId);
  if (error) throw error;
  window.dispatchEvent(new Event(WALK_SAVED_EVENT));
}

export async function fetchWalks(userId, limit = 400) {
  const { data, error } = await db
    .from('walks')
    .select(COLUMNS)
    .eq('user_id', userId)
    .order('walk_date', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data || []).map(w => ({ ...w, route: cleanRoute(w.route) }));
}

// Zona de privacidade nova: tira a zona também das caminhadas já salvas.
// Devolve quantas mudaram.
export async function applyZonesToWalks(userId, zones) {
  const { data, error } = await db.from('walks').select('id, route').eq('user_id', userId);
  if (error) throw error;
  let changed = 0;
  for (const row of data || []) {
    const before = cleanRoute(row.route);
    if (!before.length) continue;
    const after = applyZones(before, zones);
    if (JSON.stringify(after) === JSON.stringify(before)) continue;
    const { error: upErr } = await db.from('walks').update({ route: after }).eq('id', row.id).eq('user_id', userId);
    if (upErr) throw upErr;
    changed++;
  }
  return changed;
}

export async function deleteWalk(userId, id) {
  const { error } = await db.from('walks').delete().eq('id', id).eq('user_id', userId);
  if (error) throw error;
  window.dispatchEvent(new Event(WALK_SAVED_EVENT));
}

// Ranking de passos da semana entre mim e os amigos que compartilham atividade
// (função walk_friends_week). Empate divide a posição.
export async function fetchFriendsWeek() {
  const { data, error } = await db.rpc('walk_friends_week');
  if (error) throw error;
  let rank = 0;
  let last = null;
  return (data || []).map((r, i) => {
    const steps = Number(r.ww_steps) || 0;
    if (steps !== last) { rank = i + 1; last = steps; }
    return { name: r.ww_name, isMe: !!r.ww_is_me, steps, minutes: Number(r.ww_minutes) || 0, rank };
  });
}
