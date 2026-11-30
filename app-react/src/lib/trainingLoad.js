import { addDays } from './pause';

// Carga de treino no Gym (a mesma ideia do EAFIT Run): quanto a última semana
// pesou contra o ritmo das quatro semanas anteriores. Cada série concluída vale
// 1, ajustada pelo esforço anotado (RIR): até a falha pesa mais, com folga pesa
// menos. Sem RIR, vale 1. Não depende de carga nem de reps, então serve para
// peso corporal, máquinas e halteres na mesma conta.
export const ACUTE_DAYS = 7;
export const CHRONIC_WEEKS = 4;
const MIN_HISTORY_DAYS = 14; // menos que isso não há ritmo "de sempre" para comparar

export const LOAD_STATUS = {
  low: 'low', // abaixo do ritmo: semana leve ou parada
  ok: 'ok',
  high: 'high',
  spike: 'spike', // salto brusco: mais risco de lesão
};

export function setEffort(rir) {
  if (rir === null || rir === undefined || rir === '') return 1;
  const n = Number(rir);
  if (!Number.isFinite(n)) return 1;
  if (n <= 0) return 1.3;
  if (n === 1) return 1.15;
  if (n >= 3) return 0.8;
  return 1;
}

function loadBetween(sets, from, to) {
  return sets.reduce((acc, s) => (s.workout_date >= from && s.workout_date <= to ? acc + setEffort(s.rir) : acc), 0);
}

export function statusOf(ratio) {
  if (ratio < 0.8) return LOAD_STATUS.low;
  if (ratio <= 1.3) return LOAD_STATUS.ok;
  if (ratio <= 1.5) return LOAD_STATUS.high;
  return LOAD_STATUS.spike;
}

// sets: [{ workout_date, rir }] das últimas semanas (fetchRecentSets). Devolve
// { acute, chronic, ratio, status } ou null sem histórico suficiente.
export function trainingLoad(sets, today) {
  if (!sets?.length) return null;
  const acuteFrom = addDays(today, -(ACUTE_DAYS - 1));
  // Só compara com um ritmo de verdade: precisa de treino de pelo menos duas semanas atrás.
  if (!sets.some(s => s.workout_date <= addDays(today, -MIN_HISTORY_DAYS))) return null;
  const chronicTotal = loadBetween(sets, addDays(acuteFrom, -7 * CHRONIC_WEEKS), addDays(acuteFrom, -1));
  const chronic = chronicTotal / CHRONIC_WEEKS;
  if (!(chronic > 0)) return null;
  const acute = loadBetween(sets, acuteFrom, today);
  const ratio = acute / chronic;
  return {
    acute: Math.round(acute * 10) / 10,
    chronic: Math.round(chronic * 10) / 10,
    ratio: Math.round(ratio * 100) / 100,
    status: statusOf(ratio),
  };
}
