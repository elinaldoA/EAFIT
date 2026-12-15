import { addDays } from '../../lib/pause';
import { racePredictions } from './runReadings';
import { t } from '../../lib/i18n';

// Distribuição de intensidade (regra 80/20): corredores que evoluem sem se lesionar
// fazem cerca de 80% do tempo em ritmo fácil e só 20% forte. O erro comum é a "zona
// cinzenta": todo treino moderado, nem leve para recuperar nem forte para evoluir.
//
// Cada corrida das últimas 4 semanas vale pelo tempo que durou. Com as zonas de
// frequência cardíaca, Z1 e Z2 contam como fácil e o resto como forte. Sem elas, o
// esforço marcado (até 4 é fácil). Sem nenhum dos dois, o ritmo: mais lento que
// 1,15× o ritmo do 5K previsto é fácil.

export const INTENSITY_DAYS = 28;
export const MIN_INTENSITY_RUNS = 3;
export const MIN_INTENSITY_MIN = 90;
export const EASY_TARGET = 80;
const EASY_EFFORT = 4;
const EASY_PACE_FACTOR = 1.15;

function easySeconds(run, fivePace) {
  const dur = run.duration_s || 0;
  const z = run.hr?.z;
  if (Array.isArray(z) && z.length === 5) return z[0] + z[1];
  if (run.effort >= 1 && run.effort <= 10) return run.effort <= EASY_EFFORT ? dur : 0;
  if (fivePace && run.distance_m > 0) return (dur / (run.distance_m / 1000)) >= fivePace * EASY_PACE_FACTOR ? dur : 0;
  return null; // sem como classificar
}

// { easyPct, hardPct, minutes, runs, level } ou null sem corridas suficientes.
// level: 'bom' (≥ 75% fácil), 'puxado' (60–74%) ou 'cinza' (< 60%).
export function intensityMix(runs, today) {
  const since = addDays(today, -(INTENSITY_DAYS - 1));
  const list = runs.filter(r => r.run_date >= since && r.run_date <= today && r.duration_s > 0);
  const five = racePredictions(runs, today).find(p => p.key === '5k')?.seconds;
  const fivePace = five ? five / 5 : null;
  let easy = 0;
  let total = 0;
  let counted = 0;
  for (const r of list) {
    const e = easySeconds(r, fivePace);
    if (e === null) continue;
    counted++;
    easy += Math.min(e, r.duration_s);
    total += r.duration_s;
  }
  if (counted < MIN_INTENSITY_RUNS || total / 60 < MIN_INTENSITY_MIN) return null;
  const easyPct = Math.round((easy / total) * 100);
  return {
    easyPct, hardPct: 100 - easyPct, minutes: Math.round(total / 60), runs: counted,
    level: easyPct >= 75 ? 'bom' : easyPct >= 60 ? 'puxado' : 'cinza',
  };
}

export const INTENSITY_TEXT = {
  bom: () => t('✅ Boa distribuição: a maior parte dos treinos é leve, o que deixa o corpo recuperar e render nos dias fortes.'),
  puxado: () => t('🟡 Um pouco puxado: tente deixar mais corridas realmente leves, em ritmo de conversa, para chegar descansado aos treinos fortes.'),
  cinza: () => t('🟠 Zona cinzenta: quase tudo é moderado. Faça os treinos leves mais devagar e reserve o forte para 1 ou 2 dias por semana.'),
};

// Tempo sugerido de recuperação (horas) pelos pontos de esforço relativo da corrida.
export function recoveryHours(points) {
  if (!(points > 0)) return 0;
  if (points < 50) return 12;
  if (points < 100) return 24;
  if (points < 200) return 48;
  return 72;
}

export function recoveryText(hours) {
  if (hours <= 12) return t('😌 Corrida leve: dá para correr de novo amanhã.');
  if (hours <= 24) return t('🛌 Recuperação sugerida: cerca de 1 dia antes do próximo treino forte.');
  if (hours <= 48) return t('🛌 Recuperação sugerida: cerca de 2 dias. Amanhã, só um trote leve ou descanso.');
  return t('🛌 Esforço grande: reserve cerca de 3 dias de recuperação, com sono e comida em dia.');
}
