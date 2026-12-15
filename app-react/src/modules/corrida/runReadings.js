import { mondayOf } from './program';
import { addDays } from '../../lib/pause';
import { paceSeconds, bestEffort } from './runs';
import { t } from '../../lib/i18n';

// Leituras em cima das corridas já carregadas (nada aqui lê o banco): conquistas,
// carga da semana, previsão de tempo de prova e tendência de ritmo.

const HALF_M = 21097;
const MARATHON_M = 42195;

// ---- Conquistas ------------------------------------------------------------

// Maior sequência de semanas seguidas com corrida, em qualquer época.
export function longestStreakWeeks(runs) {
  const weeks = [...new Set(runs.map(r => mondayOf(r.run_date)))].sort();
  let best = 0;
  let current = 0;
  let prev = null;
  for (const w of weeks) {
    current = prev && addDays(prev, 7) === w ? current + 1 : 1;
    if (current > best) best = current;
    prev = w;
  }
  return best;
}

// Cada conquista: id, ícone, título, o que falta e o progresso (0 a 1).
const TOTAL_KM_STEPS = [50, 100, 250, 500, 1000];
const COUNT_STEPS = [1, 10, 50, 100];
const STREAK_STEPS = [4, 12, 26];

export function achievements(runs) {
  const totalKm = runs.reduce((s, r) => s + (r.distance_m || 0), 0) / 1000;
  const longestM = runs.reduce((m, r) => Math.max(m, r.distance_m || 0), 0);
  const streak = longestStreakWeeks(runs);
  const count = runs.length;
  const list = [];
  const add = (id, icon, title, have, need) => list.push({
    id, icon, title, unlocked: have >= need, progress: Math.min(1, have / need),
  });
  for (const n of COUNT_STEPS) {
    add(`count-${n}`, '🏃', n === 1 ? t('Primeira corrida') : t('{v1} corridas', { v1: n }), count, n);
  }
  add('dist-5', '5️⃣', t('Correu 5 km de uma vez'), longestM, 5000);
  add('dist-10', '🔟', t('Correu 10 km de uma vez'), longestM, 10000);
  add('dist-21', '🏅', t('Meia maratona'), longestM, HALF_M);
  add('dist-42', '🏆', t('Maratona'), longestM, MARATHON_M);
  for (const n of TOTAL_KM_STEPS) add(`total-${n}`, '🌍', t('{v1} km no total', { v1: n }), totalKm, n);
  for (const n of STREAK_STEPS) add(`streak-${n}`, '🔥', t('{v1} semanas seguidas', { v1: n }), streak, n);
  return list;
}

// Conquistas que `afterRuns` desbloqueou e `beforeRuns` ainda não tinha.
export function newAchievements(beforeRuns, afterRuns) {
  const had = new Set(achievements(beforeRuns).filter(a => a.unlocked).map(a => a.id));
  return achievements(afterRuns).filter(a => a.unlocked && !had.has(a.id));
}

// ---- Carga da semana -------------------------------------------------------

// A regra dos 10%: subir mais que isso de uma semana para a outra pesa no corpo.
export const LOAD_LIMIT = 1.1;

const sumBetween = (runs, from, to) => runs.filter(r => r.run_date >= from && r.run_date <= to)
  .reduce((s, r) => s + (r.distance_m || 0), 0);

// { thisWeek, lastWeek, avg4, roomM, level }, tudo em metros. level:
//   null     sem corrida nas últimas semanas (nada a comparar)
//   'alto'   a semana já passou de 10% sobre a anterior
//   'ok'     dentro do limite (roomM = quanto ainda cabe)
export function weeklyLoad(runs, today) {
  const monday = mondayOf(today);
  const lastMonday = addDays(monday, -7);
  const thisWeek = sumBetween(runs, monday, today);
  const lastWeek = sumBetween(runs, lastMonday, addDays(monday, -1));
  const prev = [2, 3, 4].map(i => sumBetween(runs, addDays(monday, -7 * i), addDays(monday, -7 * i + 6)));
  const avg4 = (lastWeek + prev.reduce((a, b) => a + b, 0)) / 4;
  if (!lastWeek) return { thisWeek, lastWeek, avg4, roomM: 0, level: null };
  const limit = lastWeek * LOAD_LIMIT;
  return { thisWeek, lastWeek, avg4, roomM: Math.max(0, limit - thisWeek), level: thisWeek > limit ? 'alto' : 'ok' };
}

// Esforço médio (1 a 10) das corridas da semana que o informaram; null sem nenhum.
export function weekEffort(runs, today) {
  const rated = runs.filter(r => r.run_date >= mondayOf(today) && r.run_date <= today && r.effort > 0);
  if (!rated.length) return null;
  return Math.round((rated.reduce((s, r) => s + r.effort, 0) / rated.length) * 10) / 10;
}

// ---- Metas de km -----------------------------------------------------------

const pad = n => String(n).padStart(2, '0');

// Último dia (YYYY-MM-DD) do mês de `today`.
function monthEnd(today) {
  const [y, m] = today.split('-').map(Number);
  return `${y}-${pad(m)}-${pad(new Date(y, m, 0).getDate())}`;
}

const daysBetween = (from, to) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000);

// Progresso de cada meta definida: [{ key, goalKm, doneM, pct, leftKm, perWeekKm }].
// perWeekKm = quanto correr por semana, de hoje até o fim do período, para
// fechar a meta (null na semana, que já é por semana, e quando a meta foi batida).
export function goalProgress(runs, today, goals) {
  const periods = {
    week: [mondayOf(today), addDays(mondayOf(today), 6)],
    month: [`${today.slice(0, 7)}-01`, monthEnd(today)],
    year: [`${today.slice(0, 4)}-01-01`, `${today.slice(0, 4)}-12-31`],
  };
  const out = [];
  for (const key of ['week', 'month', 'year']) {
    const goalKm = goals?.[key];
    if (!goalKm) continue;
    const [from, to] = periods[key];
    const doneM = sumBetween(runs, from, today);
    const leftKm = Math.max(0, goalKm - doneM / 1000);
    const weeksLeft = (daysBetween(today, to) + 1) / 7;
    out.push({
      key,
      goalKm,
      doneM,
      pct: Math.min(100, Math.floor((doneM / 1000 / goalKm) * 100)),
      leftKm,
      perWeekKm: key === 'week' || leftKm === 0 ? null : leftKm / Math.max(1, weeksLeft),
    });
  }
  return out;
}

// Progresso das metas da semana em tempo e em número de corridas (segunda a hoje):
// [{ key: 'minutes' | 'runs', goal, done, pct, left }]. Só as metas definidas.
export function weekCountProgress(runs, today, goals) {
  const monday = mondayOf(today);
  const week = runs.filter(r => r.run_date >= monday && r.run_date <= today);
  const out = [];
  if (goals?.minutes) {
    const done = Math.round(week.reduce((s, r) => s + (r.duration_s || 0), 0) / 60);
    out.push({ key: 'minutes', goal: goals.minutes, done, pct: Math.min(100, Math.floor((done / goals.minutes) * 100)), left: Math.max(0, goals.minutes - done) });
  }
  if (goals?.runs) {
    const done = week.length;
    out.push({ key: 'runs', goal: goals.runs, done, pct: Math.min(100, Math.floor((done / goals.runs) * 100)), left: Math.max(0, goals.runs - done) });
  }
  return out;
}

// ---- Previsão de prova -----------------------------------------------------

export const RACES = [
  { key: '5k', label: '5K', meters: 5000 },
  { key: '10k', label: '10K', meters: 10000 },
  { key: '21k', label: '21K', meters: HALF_M },
  { key: '42k', label: '42K', meters: MARATHON_M },
];

const RIEGEL = 1.06;
// Acima da meia maratona o corpo perde mais rendimento por km (glicogênio, desgaste):
// o expoente de Riegel de 1,06 deixa a maratona rápida demais para quem só fez 5K ou 10K.
// Curva contínua: 1,06 até a meia e 1,10 dali em diante.
const RIEGEL_LONG = 1.10;
const costOf = m => (m <= HALF_M ? m ** RIEGEL : HALF_M ** RIEGEL * (m / HALF_M) ** RIEGEL_LONG);
const BASIS_DAYS = 90;
const MIN_BASIS_M = 3000;

// Esforços recentes: cada corrida inteira e o melhor trecho de 3, 5, 10 e 21 km
// dos parciais do GPS. [{ m, s }]
function recentEfforts(runs, today) {
  const since = addDays(today, -BASIS_DAYS);
  const out = [];
  for (const r of runs) {
    if (r.run_date < since || r.run_date > today) continue;
    if (r.distance_m >= MIN_BASIS_M && r.duration_s > 0) out.push({ m: r.distance_m, s: r.duration_s });
    for (const k of [3, 5, 10, 21]) {
      const s = bestEffort(r.splits, k);
      if (s !== null && s > 0) out.push({ m: k * 1000, s });
    }
  }
  return out;
}

// Tempo previsto (s) para cada prova pela fórmula de Riegel, a partir do melhor
// esforço dos últimos 90 dias. Só usa base com pelo menos 40% da distância da
// prova (extrapolar de um treino curto engana). Sem base: null.
export function racePredictions(runs, today) {
  const efforts = recentEfforts(runs, today);
  return RACES.map(race => {
    let best = null;
    for (const e of efforts) {
      if (e.m < race.meters * 0.4) continue;
      const seconds = e.s * (costOf(race.meters) / costOf(e.m));
      if (best === null || seconds < best) best = seconds;
    }
    return { ...race, seconds: best === null ? null : Math.round(best) };
  });
}

// ---- Evolução do melhor esforço ---------------------------------------------

export const EFFORT_HISTORY_KM = [1, 5, 10];

// Melhor tempo (s) em `km` seguidos de cada mês, dos últimos `months` meses
// (do mais antigo ao atual), pelos parciais do GPS. [{ month: 'YYYY-MM',
// seconds }] com seconds = null no mês sem esse esforço.
export function effortHistory(runs, km, today, months = 6) {
  const [y, m] = today.split('-').map(Number);
  const keys = [];
  for (let i = months - 1; i >= 0; i--) {
    const d = new Date(y, m - 1 - i, 1);
    keys.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  }
  const best = new Map(keys.map(k => [k, null]));
  for (const r of runs) {
    const key = (r.run_date || '').slice(0, 7);
    if (!best.has(key) || r.run_date > today) continue;
    const s = bestEffort(r.splits, km);
    if (s !== null && s > 0 && (best.get(key) === null || s < best.get(key))) best.set(key, s);
  }
  return keys.map(month => ({ month, seconds: best.get(month) }));
}

// ---- Ritmo sugerido para o treino -------------------------------------------

// Faixa de ritmo (s/km) de cada tipo de treino, como múltiplo do ritmo de 5K
// previsto: leve e longão em ritmo de conversa, ritmo perto do de 10K,
// intervalado mais rápido que o 5K. Corre-caminha, descanso e treino cruzado
// não têm ritmo.
const PACE_BAND = {
  leve: [1.2, 1.35],
  longao: [1.2, 1.35],
  ritmo: [1.05, 1.1],
  intervalado: [0.93, 0.98],
};

// { from, to } em s/km (from = o mais rápido), ou null sem corridas recentes
// que sirvam de base (racePredictions) ou para treino sem ritmo. A prova usa o
// ritmo previsto para a própria distância.
export function suggestedPace(session, runs, today) {
  if (!session) return null;
  const preds = racePredictions(runs, today);
  if (session.type === 'prova') {
    const race = preds.filter(p => p.seconds !== null).find(p => Math.abs(p.meters - session.km * 1000) <= 500);
    if (!race) return null;
    const pace = race.seconds / (race.meters / 1000);
    return { from: Math.round(pace * 0.99), to: Math.round(pace * 1.02) };
  }
  const band = PACE_BAND[session.type];
  const five = preds.find(p => p.key === '5k')?.seconds;
  if (!band || !five) return null;
  const pace = five / 5;
  return { from: Math.round(pace * band[0]), to: Math.round(pace * band[1]) };
}

// Todas as faixas de ritmo de treino de uma vez, a partir do 5K previsto (a mesma base do
// ritmo sugerido de cada treino do programa): [{ key, label, from, to }] em s/km, do mais
// leve ao mais rápido. Sem base (nenhuma corrida recente que sirva): lista vazia.
export const TRAINING_PACES = [
  { key: 'leve', label: () => t('Leve (conversa fácil)') },
  { key: 'longao', label: () => t('Longão') },
  { key: 'ritmo', label: () => t('Ritmo (limiar)') },
  { key: 'intervalado', label: () => t('Intervalado (tiros)') },
];

export function trainingPaces(runs, today) {
  const out = [];
  for (const p of TRAINING_PACES) {
    const band = suggestedPace({ type: p.key }, runs, today);
    if (band) out.push({ key: p.key, label: p.label(), from: band.from, to: band.to });
  }
  return out;
}

// ---- Tendência de ritmo ----------------------------------------------------

// Ritmo médio (s/km) das últimas 4 semanas contra as 4 anteriores.
// { recent, before, delta } com delta negativo = ficou mais rápido; null sem
// corridas suficientes nos dois períodos (pelo menos 2 em cada).
export function paceTrend(runs, today) {
  const monday = mondayOf(today);
  const split = addDays(monday, -21);      // as 4 semanas recentes começam aqui (incluem a atual)
  const start = addDays(monday, -49);
  const avg = (from, to) => {
    const list = runs.filter(r => r.run_date >= from && r.run_date <= to && paceSeconds(r.duration_s, r.distance_m) !== null);
    if (list.length < 2) return null;
    const m = list.reduce((s, r) => s + r.distance_m, 0);
    const s = list.reduce((a, r) => a + r.duration_s, 0);
    return paceSeconds(s, m);
  };
  const recent = avg(split, today);
  const before = avg(start, addDays(split, -1));
  if (recent === null || before === null) return null;
  return { recent, before, delta: recent - before };
}
