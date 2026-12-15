import { t } from '../../lib/i18n';
import { dayTotals, bestStreak, formatSteps, DEFAULT_STEP_GOAL } from './walks';

// Medalhas do EAFIT Walk: marcos que ficam para sempre, calculados das próprias
// caminhadas (sem banco). Cada família tem degraus; cada degrau é uma medalha.
//   km       distância somada
//   walks    número de caminhadas
//   streak   melhor sequência de dias com a meta batida
//   day      mais passos num único dia
//   long     caminhada mais longa (minutos)
//   route    caminhadas com o percurso gravado
// Conta o que a lista recebida traz (as últimas caminhadas do histórico).

const FAMILIES = [
  { kind: 'km', icon: '🥾', goals: [10, 50, 100, 250, 500, 1000], title: n => t('{n} km caminhados', { n: n.toLocaleString('pt-BR') }) },
  { kind: 'walks', icon: '🚶', goals: [1, 10, 50, 100], title: n => (n === 1 ? t('Primeira caminhada') : t('{n} caminhadas', { n })) },
  { kind: 'streak', icon: '🔥', goals: [3, 7, 14, 30, 100], title: n => t('{n} dias seguidos com a meta', { n }) },
  { kind: 'day', icon: '👣', goals: [10000, 20000, 30000], title: n => t('{n} passos num só dia', { n: n.toLocaleString('pt-BR') }) },
  { kind: 'long', icon: '⏱️', goals: [60, 120, 180], title: n => t('Uma caminhada de {n} min', { n }) },
  { kind: 'route', icon: '🗺️', goals: [1, 10], title: n => (n === 1 ? t('Primeiro percurso gravado') : t('{n} percursos gravados', { n })) },
];

function totals(walks, stepGoal) {
  const list = walks || [];
  const days = [...dayTotals(list).values()];
  return {
    km: list.reduce((s, w) => s + (w.distance_m || 0), 0) / 1000,
    walks: list.length,
    streak: bestStreak(list, stepGoal),
    day: days.reduce((m, d) => Math.max(m, d.steps), 0),
    long: list.reduce((m, w) => Math.max(m, Math.round((w.duration_s || 0) / 60)), 0),
    route: list.filter(w => w.route?.length).length,
  };
}

// [{ id, kind, icon, title, goal, value, unlocked, progress }] na ordem das famílias.
export function walkMedals(walks, stepGoal = DEFAULT_STEP_GOAL) {
  const v = totals(walks, stepGoal);
  return FAMILIES.flatMap(f => f.goals.map(goal => ({
    id: `${f.kind}-${goal}`,
    kind: f.kind,
    icon: f.icon,
    title: f.title(goal),
    goal,
    value: v[f.kind],
    unlocked: v[f.kind] >= goal,
    progress: Math.max(0, Math.min(1, v[f.kind] / goal)),
  })));
}

// Texto do progresso de uma medalha ainda fechada: "32 de 50 km".
export function medalProgressText(m) {
  if (m.kind === 'km') return t('{v1} de {v2} km', { v1: Math.floor(m.value), v2: m.goal });
  if (m.kind === 'day') return t('{v1} de {v2} passos', { v1: formatSteps(m.value), v2: formatSteps(m.goal) });
  return `${Math.floor(m.progress * 100)}%`;
}

// A próxima medalha a conquistar em cada família (a de maior progresso fica primeiro).
export function nextMedals(walks, stepGoal = DEFAULT_STEP_GOAL) {
  const seen = new Set();
  return walkMedals(walks, stepGoal)
    .filter(m => !m.unlocked && !seen.has(m.kind) && seen.add(m.kind))
    .sort((a, b) => b.progress - a.progress);
}
