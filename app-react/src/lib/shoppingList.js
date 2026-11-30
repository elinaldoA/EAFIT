import { t, locale, decimal } from './i18n';

// Lista de compras a partir da dieta importada: soma o que cada alimento pede
// por dia vezes os dias escolhidos. O que não traz quantidade em gramas (item
// só com macros) aparece contado, para a pessoa saber que existe.
export const MAX_DAYS = 14;

const clampDays = days => Math.min(MAX_DAYS, Math.max(1, Math.floor(Number(days) || 1)));

const gramsOf = item => {
  const m = String(item?.amount || '').replace(',', '.').match(/(\d+(?:\.\d+)?)\s*g\b/i);
  return m ? Number(m[1]) : null;
};

const keyOf = label => String(label || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

// plan: [{ name, items: [{ label, icon, amount }] }] -> [{ label, icon, grams, times, unknown }] por nome.
export function shoppingItems(plan, days = 7) {
  const n = clampDays(days);
  const map = new Map();
  for (const meal of plan || []) {
    for (const item of meal.items || []) {
      if (!item?.label) continue;
      const key = keyOf(item.label);
      const e = map.get(key) || { label: item.label, icon: item.icon || '🛒', grams: 0, times: 0, unknown: 0 };
      const g = gramsOf(item);
      if (g == null) e.unknown += n; else e.grams += g * n;
      e.times += n;
      map.set(key, e);
    }
  }
  return [...map.values()].sort((a, b) => a.label.localeCompare(b.label, locale));
}

// 1250 -> "1,25 kg"; 300 -> "300 g".
export function formatGrams(g) {
  if (g >= 1000) return `${decimal(Math.round(g / 10) / 100)} kg`;
  return `${Math.round(g)} g`;
}

export function shoppingLine(it) {
  const parts = [];
  if (it.grams > 0) parts.push(formatGrams(it.grams));
  if (it.unknown > 0) parts.push(it.grams > 0 ? t('+ {n}× sem quantidade', { n: it.unknown }) : t('{n}× (sem quantidade)', { n: it.unknown }));
  return `${it.label} — ${parts.join(' ')}`;
}

// Texto para copiar ou mandar: título e uma linha por alimento.
export function shoppingText(plan, days = 7) {
  const items = shoppingItems(plan, days);
  if (!items.length) return null;
  return `${t('🛒 Lista de compras ({n} dias)', { n: clampDays(days) })}\n\n${items.map(it => `☐ ${shoppingLine(it)}`).join('\n')}\n`;
}
