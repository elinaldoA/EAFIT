import { t } from '../../lib/i18n';
import { dayTotals, dayMet, mondayOf, DEFAULT_STEP_GOAL } from './walks';

// Desafios do mês do EAFIT Walk, calculados das próprias caminhadas (sem banco):
// cada desafio tem degraus; o atual é o primeiro ainda não batido. Caminhadas
// privadas contam — o desafio é seu.
//   steps  soma de passos no mês
//   days   dias do mês em que a meta do dia foi batida
//   long   a caminhada mais longa do mês (minutos)
//   week   dias com a meta batida nesta semana (segunda a domingo)

const TIERS = {
  steps: [100000, 200000, 300000, 400000],
  days: [10, 20, 25],
  long: [45, 60, 90, 120],
  week: [5],
};

const ICON = { steps: '👣', days: '📆', long: '⏱️', week: '🔥' };

const n = v => v.toLocaleString('pt-BR');

function title(kind, goal) {
  if (kind === 'steps') return t('{n} passos no mês', { n: n(goal) });
  if (kind === 'days') return t('{n} dias com a meta batida', { n: goal });
  if (kind === 'long') return t('Uma caminhada de {n} min', { n: goal });
  return t('Bata a meta em {n} dias desta semana', { n: goal });
}

// [{ kind, icon, title, goal, value, done, tierDone, tiers }] para o mês de `today`.
export function monthlyWalkChallenges(walks, today, stepGoal = DEFAULT_STEP_GOAL) {
  const month = today.slice(0, 7);
  const monday = mondayOf(today);
  const totals = dayTotals(walks);
  const monthDays = [...totals].filter(([d]) => d.startsWith(month));
  const values = {
    steps: monthDays.reduce((s, [, tot]) => s + tot.steps, 0),
    days: monthDays.filter(([, tot]) => dayMet(tot, stepGoal)).length,
    long: (walks || []).filter(w => (w.walk_date || '').startsWith(month)).reduce((m, w) => Math.max(m, Math.round(w.duration_s / 60)), 0),
    week: [...totals].filter(([d, tot]) => d >= monday && d <= today && dayMet(tot, stepGoal)).length,
  };
  return Object.entries(TIERS).map(([kind, tiers]) => {
    const value = values[kind];
    const tierDone = tiers.filter(g => value >= g).length;
    const goal = tiers[Math.min(tierDone, tiers.length - 1)];
    return { kind, icon: ICON[kind], title: title(kind, goal), goal, value, done: tierDone === tiers.length, tierDone, tiers: tiers.length };
  });
}

// Fração do desafio (0 a 1) para a barra.
export const walkChallengeProgress = c => Math.max(0, Math.min(1, c.goal ? c.value / c.goal : 0));
