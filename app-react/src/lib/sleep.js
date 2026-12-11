import { db } from './supabase';
import { trackFeature } from './tracking';
import { addDays } from './pause';
import { t } from './i18n';
import { normalizeTime } from './supplements';

// Sono e recuperação: horas dormidas por noite (data do despertar) e a qualidade
// de 1 a 5. A meta de horas fica no aparelho (como as outras preferências leves).
export const SLEEP_MIN = 30;
export const SLEEP_MAX = 18 * 60;
export const DEFAULT_GOAL_MIN = 8 * 60;
const GOAL_KEY = 'sleep_goal_min';
const PREFS_KEY = 'sleep_prefs';

export const SLEEP_QUALITY = [
  { value: 1, emoji: '😵', label: t('Péssimo') },
  { value: 2, emoji: '😪', label: t('Ruim') },
  { value: 3, emoji: '🙂', label: t('Normal') },
  { value: 4, emoji: '😌', label: t('Bom') },
  { value: 5, emoji: '😁', label: t('Ótimo') },
];

// Hora de dormir e de acordar ("23:00" → "07:00") → minutos dormidos, passando
// pela meia-noite quando preciso. Inválido ou fora de 30 min–18 h → null.
export function minutesBetween(bed, wake) {
  const b = normalizeTime(bed);
  const w = normalizeTime(wake);
  if (!b || !w) return null;
  const toMin = x => Number(x.slice(0, 2)) * 60 + Number(x.slice(3, 5));
  let diff = toMin(w) - toMin(b);
  if (diff <= 0) diff += 24 * 60;
  return diff >= SLEEP_MIN && diff <= SLEEP_MAX ? diff : null;
}

// Minutos → "HH:MM" (reduzido ao dia).
function fmtClock(total) {
  const m = ((total % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

// Horário do lembrete de descanso: `lead` minutos antes de ir para a cama.
export function windDownTime(bedAt, lead = 30) {
  const b = normalizeTime(bedAt);
  if (!b) return null;
  return fmtClock(Number(b.slice(0, 2)) * 60 + Number(b.slice(3, 5)) - lead);
}

// Preferências no aparelho: hora de dormir/acordar habituais e o lembrete de descanso.
export function readSleepPrefs() {
  const def = { bedAt: '23:00', wakeAt: '07:00', remind: false };
  try {
    const v = JSON.parse(localStorage.getItem(PREFS_KEY) || '{}');
    return { bedAt: normalizeTime(v.bedAt) || def.bedAt, wakeAt: normalizeTime(v.wakeAt) || def.wakeAt, remind: v.remind === true };
  } catch {
    return def;
  }
}

// Hora de dormir que vale para o lembrete: a da conta (user_metadata.sleepBedAt, que o
// servidor também usa para o push) ou, sem ela, a deste aparelho.
export function bedAtOf(meta) {
  return normalizeTime(meta?.sleepBedAt) || readSleepPrefs().bedAt;
}

// Hora de acordar: quando chega o aviso para registrar a noite (user_metadata.sleepWakeAt,
// que o servidor também usa) ou, sem ela, a deste aparelho (07:00 por padrão).
export function wakeAtOf(meta) {
  return normalizeTime(meta?.sleepWakeAt) || readSleepPrefs().wakeAt;
}

export function saveSleepPrefs(prefs) {
  try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch { /* sem storage: só não lembra */ }
  try { window.dispatchEvent(new Event('sleep-changed')); } catch { /* sem window */ }
}

// "7", "7,5" (horas) + minutos opcionais → minutos, ou null se inválido.
export function parseSleepMinutes(hoursRaw, minutesRaw = '') {
  const h = String(hoursRaw ?? '').trim().replace(',', '.');
  const m = String(minutesRaw ?? '').trim();
  if (h === '' && m === '') return null;
  const hours = h === '' ? 0 : Number(h);
  const mins = m === '' ? 0 : Number(m);
  if (!Number.isFinite(hours) || !Number.isFinite(mins) || hours < 0 || mins < 0 || mins >= 60) return null;
  const total = Math.round(hours * 60 + mins);
  return total >= SLEEP_MIN && total <= SLEEP_MAX ? total : null;
}

// 450 → "7h30"; 480 → "8h".
export function fmtSleep(min) {
  if (!Number.isFinite(min)) return '—';
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  return m ? `${h}h${String(m).padStart(2, '0')}` : `${h}h`;
}

export function readSleepGoal() {
  try {
    const v = Number(localStorage.getItem(GOAL_KEY));
    return v >= 240 && v <= 720 ? Math.round(v) : DEFAULT_GOAL_MIN;
  } catch {
    return DEFAULT_GOAL_MIN;
  }
}

export function saveSleepGoal(min) {
  try { localStorage.setItem(GOAL_KEY, String(min)); } catch { /* sem storage: só não persiste */ }
}

export async function fetchSleep(userId, sinceDate = '1970-01-01') {
  const { data, error } = await db
    .from('sleep_logs')
    .select('sleep_date, minutes, quality')
    .eq('user_id', userId)
    .gte('sleep_date', sinceDate)
    .order('sleep_date', { ascending: true });
  if (error) throw error;
  return data || [];
}

export async function saveSleep(userId, sleepDate, { minutes, quality }) {
  trackFeature('sleep');
  const { error } = await db
    .from('sleep_logs')
    .upsert({ user_id: userId, sleep_date: sleepDate, minutes, quality: quality || null }, { onConflict: 'user_id,sleep_date' });
  if (error) throw error;
}

export async function deleteSleep(userId, sleepDate) {
  const { error } = await db.from('sleep_logs').delete().eq('user_id', userId).eq('sleep_date', sleepDate);
  if (error) throw error;
}

const round1 = n => Math.round(n * 10) / 10;

// Resumo dos últimos 7 dias (hoje incluso): média, dívida de sono em relação à
// meta (só noites registradas; sobra de uma noite não paga a falta de outra),
// qualidade média e quantas noites foram registradas.
export function summarizeSleep(rows, goalMin = DEFAULT_GOAL_MIN, today) {
  const since = addDays(today, -6);
  const week = (rows || []).filter(r => r.sleep_date >= since && r.sleep_date <= today && Number.isFinite(Number(r.minutes)));
  if (!week.length) return { nights: 0, avgMin: null, debtMin: 0, quality: null, level: null };
  const mins = week.map(r => Number(r.minutes));
  const avgMin = Math.round(mins.reduce((a, b) => a + b, 0) / mins.length);
  const debtMin = mins.reduce((a, m) => a + Math.max(0, goalMin - m), 0);
  const qs = week.map(r => Number(r.quality)).filter(q => q >= 1 && q <= 5);
  const ratio = avgMin / goalMin;
  return {
    nights: week.length,
    avgMin,
    debtMin,
    quality: qs.length ? round1(qs.reduce((a, b) => a + b, 0) / qs.length) : null,
    level: ratio >= 0.9 ? 'good' : ratio >= 0.75 ? 'ok' : 'low',
  };
}

// Últimas `days` noites em ordem, com minutes null onde não houve registro.
export function sleepSeries(rows, today, days = 14) {
  const byDate = new Map((rows || []).map(r => [r.sleep_date, r]));
  return Array.from({ length: days }, (_, i) => {
    const date = addDays(today, -(days - 1 - i));
    const r = byDate.get(date);
    return { date, minutes: r ? Number(r.minutes) : null, quality: r?.quality ?? null };
  });
}

// Dica de recuperação a partir da última noite registrada e da semana.
// `hardTrainings` = treinos concluídos nos últimos 3 dias (carga recente).
export function recoveryTip({ lastNight, summary, goalMin = DEFAULT_GOAL_MIN, hardTrainings = 0 }) {
  if (!summary?.nights) return t('Registre quanto você dormiu para ver sua recuperação.');
  const short = lastNight != null && lastNight < 6 * 60;
  if (short && hardTrainings >= 2) return t('Noite curta e treinos seguidos: reduza a carga hoje ou faça um treino leve e durma mais cedo.');
  if (short) return t('Dormiu menos de 6h: aqueça mais, evite cargas máximas e tente dormir mais cedo hoje.');
  if (summary.debtMin >= 3 * 60) return t('Você acumulou {h} de sono a menos na semana. Vá para a cama mais cedo nos próximos dias.', { h: fmtSleep(summary.debtMin) });
  if (summary.level === 'good' && lastNight != null && lastNight >= goalMin) return t('Sono em dia: seu corpo está recuperado para treinar forte.');
  if (summary.level === 'low') return t('A média da semana está abaixo da meta. Sono é onde o músculo se recupera: priorize dormir.');
  return t('Sono razoável. Manter horários regulares ajuda a recuperar melhor.');
}
