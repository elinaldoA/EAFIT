import { RUN_GOALS, RUN_LEVELS, effectiveGoal, isLongGoal, mondayOf } from '../modules/corrida/program';
import { validWeeklyGoal } from './profileValidation';

// Passo opcional "Seu objetivo" do cadastro de Corrida e Caminhada
// (OnboardingScreen + OnboardingGoalStep). Só usa campos que já existem na
// conta (user_metadata): weeklyGoal, runGoal, runNivel, runStart, runWeeklyRuns.
// A meta diária de passos da Caminhada fica no aparelho (modules/caminhada/walks.js).

// Esportes com o passo de objetivo (módulos sem plano de musculação).
export const GOAL_SPORTS = ['corrida', 'caminhada'];
export const hasGoalStep = esporte => GOAL_SPORTS.includes(esporte);

// Dias de corrida por semana que o programa de cada nível já monta
// (modules/corrida/program.js: iniciante 3 corridas, intermediário 4, avançado 5).
const RUN_DAYS_BY_LEVEL = { iniciante: 3, intermediario: 4, avancado: 5 };

// Meta semanal inicial sugerida pelo nível (vazio = nível não escolhido).
export function suggestedRunDays(nivel) {
  return RUN_LEVELS.includes(nivel) ? RUN_DAYS_BY_LEVEL[nivel] : null;
}

// Objetivos oferecidos: os do programa de corrida (iniciante não vê meia nem maratona).
export const goalChoices = nivel => RUN_GOALS.filter(g => !(isLongGoal(g) && nivel === 'iniciante'));

// Metas diárias de passos oferecidas na Caminhada (a padrão, 8.000, é a do app).
export const STEP_GOAL_CHOICES = [5000, 8000, 10000, 12000];

// Campos da conta para o que a pessoa respondeu no passo. Vazio = não grava nada.
// `days` é a meta semanal escolhida ('' = usa a sugestão do nível, só na corrida).
export function goalProfileFields({ esporte, nivel, runGoal, days, today }) {
  const fields = {};
  const suggested = esporte === 'corrida' ? suggestedRunDays(nivel) : null;
  const weekly = validWeeklyGoal(days) ? String(days) : (suggested ? String(suggested) : '');
  if (weekly) fields.weeklyGoal = weekly;
  if (esporte === 'corrida') {
    if (weekly) fields.runWeeklyRuns = Number(weekly);
    if (RUN_GOALS.includes(runGoal)) {
      fields.runGoal = effectiveGoal(runGoal, nivel);
      if (RUN_LEVELS.includes(nivel)) fields.runNivel = nivel;
      fields.runStart = mondayOf(today);
    }
  }
  return fields;
}
