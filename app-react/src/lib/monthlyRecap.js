import { db } from './supabase';

import { t } from './i18n';
const MONTHS = [t('janeiro'), t('fevereiro'), t('março'), t('abril'), t('maio'), t('junho'), t('julho'), t('agosto'), t('setembro'), t('outubro'), t('novembro'), t('dezembro')];
const WEEKDAYS = [t('domingo'), t('segunda'), t('terça'), t('quarta'), t('quinta'), t('sexta'), t('sábado')];

const pad = n => String(n).padStart(2, '0');

// 'YYYY-MM-DD' → { y, m (0-11), d }. Só componentes: nada de fuso do navegador.
function parts(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return { y, m: m - 1, d };
}

function weekdayOf(dateStr) {
  const { y, m, d } = parts(dateStr);
  return new Date(Date.UTC(y, m, d)).getUTCDay();
}

function dayNumber(dateStr) {
  const { y, m, d } = parts(dateStr);
  return Math.round(Date.UTC(y, m, d) / 86400000);
}

// Limites do mês de `today` deslocado por `offset` (0 = este mês, -1 = anterior).
export function monthBounds(today, offset = 0) {
  const { y, m } = parts(today);
  const first = new Date(Date.UTC(y, m + offset, 1));
  const fy = first.getUTCFullYear();
  const fm = first.getUTCMonth();
  const last = new Date(Date.UTC(fy, fm + 1, 0)).getUTCDate();
  return {
    start: `${fy}-${pad(fm + 1)}-01`,
    end: `${fy}-${pad(fm + 1)}-${pad(last)}`,
    label: t('{month} de {year}', { month: MONTHS[fm], year: fy }),
  };
}

// Ano da retrospectiva anual: em janeiro ainda mostra o ano que acabou.
export function recapYearOf(today) {
  const { y, m } = parts(today);
  return m === 0 ? y - 1 : y;
}

function yearBounds(today) {
  const y = recapYearOf(today);
  return { start: `${y}-01-01`, end: `${y}-12-31`, label: String(y) };
}

function inRange(date, { start, end }) {
  return date >= start && date <= end;
}

// Maior sequência de dias seguidos entre as datas dadas.
export function longestStreak(dates) {
  const days = [...new Set(dates)].map(dayNumber).sort((a, b) => a - b);
  let best = 0;
  let run = 0;
  let prev = null;
  for (const n of days) {
    run = prev !== null && n === prev + 1 ? run + 1 : 1;
    best = Math.max(best, run);
    prev = n;
  }
  return best;
}

export function pctChange(cur, prev) {
  if (!prev) return null;
  return Math.round(((cur - prev) / prev) * 100);
}

// Retrospectiva do mês: tudo calculado dos treinos concluídos e das séries
// feitas (as mesmas fontes do Dashboard). `allTimeLogs` = séries com carga de
// todo o histórico ({ exercise_name, carga, reps, workout_date }).
export function buildMonthlyRecap({ workouts, allTimeLogs, today, offset = 0 }) {
  // offset 'year' = o ano inteiro, sem comparação com o anterior.
  const yearly = offset === 'year';
  const range = yearly ? yearBounds(today) : monthBounds(today, offset);
  // Mês em andamento (offset 0) é comparado com o mesmo pedaço do anterior
  // (do dia 1 até o dia de hoje): contra o mês anterior inteiro, no meio do
  // mês quase sempre dava "queda", mesmo para quem treinava no mesmo ritmo.
  const partial = offset === 0;
  const prevRange = yearly ? { start: '', end: '' } : monthBounds(today, offset - 1);
  if (partial) {
    const lastDay = Number(prevRange.end.slice(8));
    prevRange.end = `${prevRange.end.slice(0, 8)}${pad(Math.min(parts(today).d, lastDay))}`;
  }

  const done = (workouts || []).filter(w => w.completed);
  const inMonth = done.filter(w => inRange(w.workout_date, range));
  const inPrev = done.filter(w => inRange(w.workout_date, prevRange));
  const dates = [...new Set(inMonth.map(w => w.workout_date))];

  const minutes = Math.round(inMonth.reduce((a, w) => a + (Number(w.duration_seconds) || 0), 0) / 60);

  let volume = 0;
  const bestBefore = {};
  const bestInMonth = {};
  const firstInYear = {}; // { exercício: { date, carga } }, só no resumo anual
  for (const s of allTimeLogs || []) {
    const carga = parseFloat(s.carga);
    if (!Number.isFinite(carga) || carga <= 0 || !s.workout_date) continue;
    if (inRange(s.workout_date, range)) {
      const reps = parseFloat(s.reps);
      if (Number.isFinite(reps) && reps > 0) volume += carga * reps;
      bestInMonth[s.exercise_name] = Math.max(bestInMonth[s.exercise_name] || 0, carga);
      if (yearly) {
        const first = firstInYear[s.exercise_name];
        if (!first || s.workout_date < first.date) firstInYear[s.exercise_name] = { date: s.workout_date, carga };
        else if (s.workout_date === first.date) first.carga = Math.max(first.carga, carga);
      }
    } else if (s.workout_date < range.start) {
      bestBefore[s.exercise_name] = Math.max(bestBefore[s.exercise_name] || 0, carga);
    }
  }
  // Recorde = bateu a maior carga que já tinha registrada (o primeiro registro
  // de um exercício não conta como recorde).
  // No ano, quem começou o exercício dentro dele é comparado com o primeiro dia.
  const prCount = Object.keys(bestInMonth).filter(n => {
    const base = bestBefore[n] || firstInYear[n]?.carga;
    return base && bestInMonth[n] > base;
  }).length;

  const byWeekday = {};
  inMonth.forEach(w => { const d = weekdayOf(w.workout_date); byWeekday[d] = (byWeekday[d] || 0) + 1; });
  const favEntry = Object.entries(byWeekday).sort((a, b) => b[1] - a[1] || a[0] - b[0])[0];

  return {
    label: range.label,
    yearly,
    treinos: inMonth.length,
    treinosPrev: inPrev.length,
    deltaPct: pctChange(inMonth.length, inPrev.length),
    deltaPartial: partial,
    activeDays: dates.length,
    minutes,
    volume: Math.round(volume),
    prCount,
    bestStreak: longestStreak(dates),
    favWeekday: favEntry ? WEEKDAYS[Number(favEntry[0])] : null,
  };
}

export function formatMinutes(total) {
  if (!total) return '0 min';
  const h = Math.floor(total / 60);
  const m = total % 60;
  return h ? `${h}h${m ? ` ${m}min` : ''}` : `${m} min`;
}

// Treinos do mês anterior e do atual (a retrospectiva compara os dois).
export async function fetchRecapWorkouts(userId, today) {
  const months = monthBounds(today, -2).start;
  const year = yearBounds(today).start;
  const since = year < months ? year : months;
  const { data, error } = await db
    .from('workouts')
    .select('workout_date, completed, duration_seconds')
    .eq('user_id', userId)
    .gte('workout_date', since);
  if (error) throw error;
  return data || [];
}
