import { t } from '../../lib/i18n';
import { loadSeries, trainingStatus, relativeEffort } from './runLoad';
import { recoveryHours } from './runIntensity';

// Prontidão para correr hoje (o "Training Readiness" do Garmin/Whoop, em versão
// simples): junta o frescor do corpo (forma − fadiga, runLoad.js) com a
// recuperação que ainda falta das corridas dos últimos 3 dias (recoveryHours).
// Tudo calculado das corridas já carregadas; sem dados suficientes, devolve null
// e o cartão nem aparece.

const HARD_SESSIONS = new Set(['intervalado', 'ritmo', 'longao']);
const RECOVERY_LOOKBACK_DAYS = 3;

const daysBetween = (from, to) => Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86400000);

// Horas de recuperação que ainda faltam das corridas dos últimos 3 dias (0 = recuperado).
export function remainingRecovery(runs, today) {
  let left = 0;
  for (const r of runs) {
    const ago = daysBetween(r.run_date, today);
    if (ago < 1 || ago > RECOVERY_LOOKBACK_DAYS) continue;
    left = Math.max(left, recoveryHours(relativeEffort(r).points) - ago * 24);
  }
  return Math.max(0, left);
}

// { level, form, fatigue, remaining, ranToday, swap } ou null sem histórico (42 dias).
// level: 'forte' | 'normal' | 'leve' | 'descanso'. swap: o treino do programa é puxado e o corpo pede menos.
export function readiness(runs, today, session = null) {
  const status = trainingStatus(loadSeries(runs, today, 42));
  if (!status) return null;
  const remaining = remainingRecovery(runs, today);
  const ranToday = runs.some(r => r.run_date === today);
  let level;
  if (status.key === 'sobrecarga') level = 'descanso';
  else if (status.key === 'carregado' || remaining >= 24) level = 'leve';
  else if (status.key === 'descansado' && remaining === 0) level = 'forte';
  else level = 'normal';
  const swap = !!session && HARD_SESSIONS.has(session.type) && (level === 'descanso' || level === 'leve');
  return { level, form: status.form, fatigue: status.fatigue, remaining: Math.round(remaining), ranToday, swap };
}

export const READINESS_TITLE = {
  forte: () => t('💪 Pronto para um treino forte'),
  normal: () => t('✅ Pronto para correr'),
  leve: () => t('🙂 Melhor um treino leve'),
  descanso: () => t('🛌 Hoje é dia de descansar'),
};

export const READINESS_TEXT = {
  forte: () => t('O corpo está descansado: bom dia para tiros, ritmo forte ou um longão.'),
  normal: () => t('Carga em dia com a sua forma. Siga o treino de hoje no ritmo planejado.'),
  leve: () => t('Ainda há cansaço acumulado. Corra leve, em ritmo de conversa, e deixe o forte para outro dia.'),
  descanso: () => t('A fadiga está bem acima da sua forma. Descanse ou faça uma caminhada: é assim que o corpo evolui sem lesão.'),
};

export const SWAP_TEXT = () => t('O treino de hoje é puxado: considere trocar por uma corrida leve.');
export const RAN_TODAY_TEXT = () => t('Você já correu hoje: o próximo treino forte pede recuperação.');

