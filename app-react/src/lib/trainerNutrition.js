import { db } from './supabase';
import { computeNutritionGoals, nutritionProfile, effectiveNutritionGoals, readGoalOverride } from './nutritionGoals';
import { normalizeRestrictions } from './dietRestrictions';

// Compartilhamento da alimentação com o personal: autorização à parte, desligada
// por padrão, que só o aluno liga (Perfil → Meu personal).
export async function fetchShareNutrition() {
  const { data, error } = await db.rpc('my_share_nutrition');
  if (error) throw error;
  return !!data;
}

export async function setShareNutrition(share) {
  const { error } = await db.rpc('set_share_nutrition', { p_share: !!share });
  if (error) throw error;
}

// Alimentação do aluno (últimos 14 dias). `shared: false` = o aluno não autorizou.
export async function fetchClientNutrition(clientId) {
  const { data, error } = await db.rpc('trainer_client_nutrition', { p_client: clientId });
  if (error) throw error;
  return data || { shared: false };
}

// Resumo para a ficha: metas do aluno, dias registrados com o % da meta de
// calorias e de proteína, médias só dos dias com registro e restrições.
export function summarizeNutrition(data) {
  const md = data?.profile || {};
  const goals = effectiveNutritionGoals(nutritionProfile(md, null), readGoalOverride(md)) || computeNutritionGoals(md);
  const days = (data?.days || [])
    .filter(d => (d.kcal || 0) > 0 || (d.protein || 0) > 0)
    .map(d => ({
      date: String(d.d).slice(0, 10), kcal: d.kcal || 0, protein: d.protein || 0, carbs: d.carbs || 0, fat: d.fat || 0,
      kcalPct: goals?.kcal ? Math.round(((d.kcal || 0) / goals.kcal) * 100) : null,
      proteinPct: goals?.protein ? Math.round(((d.protein || 0) / goals.protein) * 100) : null,
    }))
    .sort((a, b) => (a.date < b.date ? 1 : -1));
  const avg = key => (days.length ? Math.round(days.reduce((s, d) => s + d[key], 0) / days.length) : 0);
  const entriesByDate = {};
  for (const e of data?.entries || []) (entriesByDate[String(e.d).slice(0, 10)] ||= []).push(e);
  return {
    goals, days, loggedDays: days.length,
    avgKcal: avg('kcal'), avgProtein: avg('protein'),
    restrictions: normalizeRestrictions(md.dietRestrictions),
    entriesByDate,
  };
}
