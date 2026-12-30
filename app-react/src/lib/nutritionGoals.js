import { BODY_LIMITS } from './profileValidation';
import { userKey } from './userKey';

// Meta principal quando a conta não tem uma salva (a mesma do cadastro).
export const DEFAULT_META = 'massa';

const PROFILE_FIELDS = ['sexo', 'idade', 'peso', 'altura', 'meta', 'weeklyGoal'];

// Dados do perfil que entram nas metas de nutrição, lidos como o Perfil lê:
// o que está na conta, senão a cópia do aparelho (profile_*), senão o padrão.
// Perfil e Nutrição usam esta mesma leitura: antes a Nutrição lia só a conta e,
// para quem não tinha a meta salva nela, mostrava calorias e proteína diferentes
// das do Perfil.
export function nutritionProfile(md = {}, storage = globalThis.localStorage) {
  const read = key => {
    try { return storage?.getItem(`profile_${key}`) || ''; } catch { return ''; }
  };
  const out = { ...md };
  for (const key of PROFILE_FIELDS) out[key] = md[key] || read(key) || '';
  out.meta ||= DEFAULT_META;
  return out;
}

// Ajuste de calorias sobre o gasto total (TDEE) e proteína em g/kg por meta.
const GOAL_PLAN = {
  massa:       { kcalFactor: 1.10, proteinPerKg: 2.0 },
  forca:       { kcalFactor: 1.05, proteinPerKg: 1.8 },
  emagrecer:   { kcalFactor: 0.80, proteinPerKg: 2.0 },
  definicao:   { kcalFactor: 0.90, proteinPerKg: 2.2 },
  saude:       { kcalFactor: 1.00, proteinPerKg: 1.4 },
  resistencia: { kcalFactor: 1.00, proteinPerKg: 1.5 },
};
const FAT_KCAL_SHARE = 0.25;
export const MIN_KCAL = { M: 1500, F: 1200 };
// Fibra: 14 g a cada 1000 kcal (Dietary Reference Intakes). Sódio: teto de
// 2000 mg por dia (OMS).
const FIBER_PER_1000_KCAL = 14;
export const SODIUM_LIMIT_MG = 2000;
const SUGAR_KCAL_SHARE = 0.1;
const SAT_FAT_KCAL_SHARE = 0.1;

// Fator de calorias da meta principal sobre o gasto do dia.
export const goalKcalFactor = meta => (GOAL_PLAN[meta] || GOAL_PLAN.saude).kcalFactor;

// Fator de atividade pela frequência semanal de treino.
// Sem meta salva vale o padrão do app (5 treinos), o mesmo do Perfil.
function activityFactor(weeklyGoal) {
  const days = parseInt(weeklyGoal, 10) || 5;
  if (days <= 1) return 1.2;
  if (days <= 3) return 1.375;
  if (days <= 5) return 1.55;
  return 1.725;
}

const inRange = (v, [min, max]) => Number.isFinite(v) && v >= min && v <= max;

// Estimativa (Mifflin-St Jeor) de calorias, proteína, carboidrato e gordura
// por dia, mais a meta de fibra e o teto de sódio. Devolve null enquanto faltar sexo, idade, peso ou altura válidos.
export function computeNutritionGoals({ sexo, idade, peso, altura, meta, weeklyGoal } = {}) {
  const age = parseFloat(idade);
  const kg = parseFloat(peso);
  const cm = parseFloat(altura);
  if (!['M', 'F'].includes(sexo)) return null;
  if (!inRange(age, BODY_LIMITS.idade) || !inRange(kg, BODY_LIMITS.peso) || !inRange(cm, BODY_LIMITS.altura)) return null;

  const bmr = 10 * kg + 6.25 * cm - 5 * age + (sexo === 'M' ? 5 : -161);
  const plan = GOAL_PLAN[meta] || GOAL_PLAN.saude;
  const kcal = Math.max(MIN_KCAL[sexo], Math.round((bmr * activityFactor(weeklyGoal) * plan.kcalFactor) / 10) * 10);

  const protein = Math.round(kg * plan.proteinPerKg);
  const fat = Math.round((kcal * FAT_KCAL_SHARE) / 9);
  const carbs = Math.max(0, Math.round((kcal - protein * 4 - fat * 9) / 4));
  const fiber = Math.round((kcal / 1000) * FIBER_PER_1000_KCAL);
  // Teto de açúcares e de gordura saturada: 10% das calorias (OMS), em gramas.
  const sugar = Math.round((kcal * SUGAR_KCAL_SHARE) / 4);
  const satFat = Math.round((kcal * SAT_FAT_KCAL_SHARE) / 9);
  return { kcal, protein, carbs, fat, fiber, sodium: SODIUM_LIMIT_MG, sugar, satFat };
}

// ---- Metas próprias e dia de treino ------------------------------------------
// Quem tem nutricionista (ou quer outro número) define as suas: ficam na conta
// (user_metadata.nutritionGoalOverride) e valem no lugar da fórmula, campo a campo.
// O que não for preenchido segue calculado, a partir das calorias e da proteína finais.
export const GOAL_LIMITS = { kcal: [800, 8000], protein: [20, 500], carbs: [0, 1000], fat: [10, 400] };
export const GOAL_FIELDS = ['kcal', 'protein', 'carbs', 'fat'];

// Lê o que o usuário digitou ({ kcal: '2400', protein: '' ... }). Campo vazio vira "usar o calculado".
// -> { value: { kcal?, protein?, carbs?, fat? } | null } ou { error: 'kcal' | ... }.
export function cleanGoalOverride(input = {}) {
  const value = {};
  for (const key of GOAL_FIELDS) {
    const raw = String(input[key] ?? '').trim().replace(',', '.');
    if (raw === '') continue;
    const n = Number(raw);
    if (!inRange(n, GOAL_LIMITS[key])) return { error: key };
    value[key] = Math.round(n);
  }
  return { value: Object.keys(value).length ? value : null };
}

// O que está guardado na conta, descartando o que vier torto.
export function readGoalOverride(md = {}) {
  const raw = md?.nutritionGoalOverride;
  if (!raw || typeof raw !== 'object') return null;
  const out = {};
  for (const key of GOAL_FIELDS) {
    const n = Number(raw[key]);
    if (inRange(n, GOAL_LIMITS[key])) out[key] = Math.round(n);
  }
  return Object.keys(out).length ? out : null;
}

// Metas do dia: a fórmula, com os campos próprios por cima. Sem dados do corpo, só
// há meta se as calorias foram definidas pela pessoa. { ...metas, custom: true } quando mexeu em algo.
export function effectiveNutritionGoals(profile, override = null) {
  const base = computeNutritionGoals(profile);
  if (!override) return base;
  const kcal = override.kcal ?? base?.kcal;
  if (!kcal) return base;
  const protein = override.protein ?? base?.protein ?? Math.round((kcal * 0.25) / 4);
  const fat = override.fat ?? Math.round((kcal * FAT_KCAL_SHARE) / 9);
  const carbs = override.carbs ?? Math.max(0, Math.round((kcal - protein * 4 - fat * 9) / 4));
  return {
    kcal, protein, carbs, fat,
    fiber: Math.round((kcal / 1000) * FIBER_PER_1000_KCAL),
    sodium: SODIUM_LIMIT_MG,
    sugar: Math.round((kcal * SUGAR_KCAL_SHARE) / 4),
    satFat: Math.round((kcal * SAT_FAT_KCAL_SHARE) / 9),
    custom: true,
  };
}

// Treino de hoje: metade das calorias queimadas (o gasto da fórmula já conta uma parte
// dos treinos da semana) soma às calorias do dia, em múltiplos de 10 e até 600, e vai
// para os carboidratos. 0 sem treino ou sem estimativa.
export const TRAINING_BONUS_SHARE = 0.5;
export const TRAINING_BONUS_MAX = 600;
export function trainingKcalBonus(burnedKcal) {
  const burned = Number(burnedKcal);
  if (!(burned > 0)) return 0;
  return Math.min(TRAINING_BONUS_MAX, Math.round((burned * TRAINING_BONUS_SHARE) / 10) * 10);
}

export function withTrainingBonus(goals, bonus) {
  if (!goals || !(bonus > 0)) return goals;
  return { ...goals, kcal: goals.kcal + bonus, carbs: goals.carbs + Math.round(bonus / 4), bonus };
}

// As calorias queimadas no treino do dia ficam no aparelho (a Nutrição lê de lá).
const burnedKey = date => userKey(`workout_kcal_${date}`);
export function saveWorkoutKcal(date, kcal) {
  try {
    if (kcal > 0) localStorage.setItem(burnedKey(date), String(Math.round(kcal)));
  } catch { /* sem storage: só não entra o bônus */ }
}
export function readWorkoutKcal(date) {
  try { return Number(localStorage.getItem(burnedKey(date))) || 0; } catch { return 0; }
}
