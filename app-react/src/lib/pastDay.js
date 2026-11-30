import { addEntry, removeEntry, fetchEntries, readCachedEntries } from './nutritionEntries';
import { fetchNutritionLog, upsertNutritionLog } from './proteinLog';
import { applyFood, EMPTY_TOTALS } from './nutritionTotals';
import { enqueue } from './syncQueue';
import { addDays } from './pause';

// Registrar (ou completar) um dia que já passou: o diário por refeição e os totais
// do dia andam juntos, como em hoje. Os totais sobem ou descem pelo que entra ou sai,
// então o que já estava no dia (inclusive um ajuste manual sem detalhe) continua lá.
export const PAST_DAYS = 30;

// Ontem e os dias antes, do mais recente ao mais antigo.
export function pastDates(today, n = PAST_DAYS) {
  return Array.from({ length: n }, (_, i) => addDays(today, -(i + 1)));
}

// Totais depois de somar (sign 1) ou tirar (sign -1) uma lista de alimentos.
export function applyFoods(totals, foods, sign = 1) {
  return foods.reduce((acc, f) => applyFood(acc, f, sign), totals || EMPTY_TOTALS);
}

async function saveTotals(userId, date, totals) {
  try {
    await upsertNutritionLog(userId, date, totals);
  } catch (err) {
    console.error('upsertNutritionLog:', err);
    enqueue('nutrition_log', { userId, date, totals });
  }
}

// Diário e totais do dia. Sem rede, o que há no aparelho.
export async function loadPastDay(userId, date) {
  const [entries, totals] = await Promise.all([
    fetchEntries(userId, date).catch(() => readCachedEntries(date)),
    fetchNutritionLog(userId, date).catch(() => null),
  ]);
  return { entries, totals: totals || EMPTY_TOTALS };
}

// Registra os alimentos na refeição do dia e atualiza os totais. Devolve o dia novo.
export async function addToPastDay(userId, date, foods, meal, totals) {
  for (const f of foods) {
    await addEntry(userId, date, {
      icon: f.icon, label: f.label || 'Alimento', g: f.g, kcal: f.kcal, carbs: f.carbs, fat: f.fat,
      fiber: f.fiber, sodium: f.sodium, sugar: f.sugar, satFat: f.satFat, micros: f.micros,
    }, meal);
  }
  const next = applyFoods(totals, foods, 1);
  await saveTotals(userId, date, next);
  return { entries: readCachedEntries(date), totals: next };
}

export async function removeFromPastDay(userId, date, entry, totals) {
  await removeEntry(userId, date, entry.id);
  const next = applyFoods(totals, [entry], -1);
  await saveTotals(userId, date, next);
  return { entries: readCachedEntries(date), totals: next };
}
