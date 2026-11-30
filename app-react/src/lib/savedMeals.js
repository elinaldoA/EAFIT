import { cleanMicros } from './micronutrients';
// "Minhas refeições": combos nomeados ("Meu café", "Marmita de frango") que se
// registram de uma vez. Ficam na conta (user_metadata.savedMeals), com os
// alimentos como estavam no diário quando foram salvos: não acompanham mudança
// da base depois.
export const MAX_SAVED_MEALS = 12;
export const MAX_SAVED_ITEMS = 12;
export const NAME_MAX = 30;

const num = v => (Number.isFinite(Number(v)) ? Math.max(0, Math.round(Number(v) * 10) / 10) : 0);
const optional = v => (v == null || v === '' || !Number.isFinite(Number(v)) ? null : Math.max(0, Math.round(Number(v) * 10) / 10));

function cleanItem(f) {
  const item = {
    label: String(f.label || 'Alimento').slice(0, 60), icon: f.icon || '🍽️',
    g: num(f.g), kcal: Math.round(num(f.kcal)), carbs: num(f.carbs), fat: num(f.fat),
  };
  for (const k of ['fiber', 'sodium', 'sugar', 'satFat']) {
    const v = optional(f[k]);
    if (v !== null) item[k] = v;
  }
  const micros = cleanMicros(f.micros);
  if (micros) item.micros = micros;
  return item;
}

// Lista da conta, descartando o que vier torto.
export function readSavedMeals(md = {}) {
  const raw = md?.savedMeals;
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(m => m && typeof m.id === 'string' && typeof m.name === 'string' && m.name.trim() && Array.isArray(m.items) && m.items.length)
    .slice(0, MAX_SAVED_MEALS)
    .map(m => ({ id: m.id, name: m.name.trim().slice(0, NAME_MAX), items: m.items.slice(0, MAX_SAVED_ITEMS).map(cleanItem) }));
}

export function mealTotals(items) {
  return items.reduce(
    (s, f) => ({ g: s.g + (f.g || 0), kcal: s.kcal + (f.kcal || 0), carbs: s.carbs + (f.carbs || 0), fat: s.fat + (f.fat || 0) }),
    { g: 0, kcal: 0, carbs: 0, fat: 0 },
  );
}

// Cria o combo a partir dos registros de uma refeição do diário. { meal } ou { error }.
export function buildSavedMeal(name, entries, list = []) {
  const clean = String(name || '').trim().slice(0, NAME_MAX);
  if (!clean) return { error: 'name' };
  if (!entries?.length) return { error: 'empty' };
  if (list.length >= MAX_SAVED_MEALS) return { error: 'limit' };
  if (list.some(m => m.name.toLocaleLowerCase() === clean.toLocaleLowerCase())) return { error: 'duplicate' };
  const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  return { meal: { id, name: clean, items: entries.slice(0, MAX_SAVED_ITEMS).map(cleanItem) } };
}

export const removeSavedMeal = (list, id) => list.filter(m => m.id !== id);
