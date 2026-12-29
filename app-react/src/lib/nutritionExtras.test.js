// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';

const h = vi.hoisted(() => ({ upsert: vi.fn(), rows: [], enqueue: vi.fn(), entryRows: [] }));
vi.mock('./supabase', () => ({
  db: {
    from: table => ({
      upsert: (...a) => h.upsert(table, ...a),
      delete: () => ({ eq: () => ({ eq: () => Promise.resolve({ error: null }) }) }),
      select: () => ({ eq: () => ({ eq: () => ({ order: () => Promise.resolve({ data: h.entryRows, error: null }), maybeSingle: () => Promise.resolve({ data: null, error: null }) }) }) }),
    }),
  },
}));
vi.mock('./syncQueue', () => ({ enqueue: (...a) => h.enqueue(...a), queueSize: () => 0, supersedeQueued: () => {} }));

import { violates, normalizeRestrictions, filterFoods, templateAllowed, readRestrictions } from './dietRestrictions';
import { suggestGoalMeals, __TEMPLATES } from './goalMeals';
import { readSavedMeals, buildSavedMeal, removeSavedMeal, mealTotals, MAX_SAVED_MEALS } from './savedMeals';
import { shoppingItems, shoppingText, formatGrams } from './shoppingList';
import { diaryCsv } from './nutritionExport';
import { pastDates, applyFoods, addToPastDay, removeFromPastDay } from './pastDay';
import { FOOD_DATABASE } from '../data/foodDatabase';

beforeEach(() => { localStorage.clear(); h.upsert.mockReset().mockResolvedValue({ error: null }); h.enqueue.mockReset(); h.entryRows = []; });

describe('restrições alimentares', () => {
  it('vegetariano barra carnes e peixes, mas aceita ovo e leite', () => {
    const r = ['vegetariano'];
    for (const n of ['Peito de frango grelhado', 'Tilápia grelhada', 'Salmão grelhado', 'Carne moída refogada', 'Feijoada', 'Atum em lata (natural)']) expect(violates(n, r)).toBe(true);
    for (const n of ['Ovo cozido', 'Leite integral', 'Queijo cottage', 'Tofu', 'Arroz branco cozido']) expect(violates(n, r)).toBe(false);
  });
  it('vegano barra também ovo, laticínios e mel, mas aceita leite vegetal', () => {
    const r = ['vegano'];
    for (const n of ['Ovo cozido', 'Whey protein (pó)', 'Iogurte natural', 'Mel', 'Crepioca', 'Frango desfiado']) expect(violates(n, r)).toBe(true);
    for (const n of ['Tofu', 'Leite de aveia', 'Manteiga de amendoim', 'Grão-de-bico cozido', 'Banana prata']) expect(violates(n, r)).toBe(false);
  });
  it('sem lactose barra leite e derivados, mas não o ovo', () => {
    const r = ['sem_lactose'];
    for (const n of ['Leite desnatado', 'Queijo muçarela', 'Whey protein (pó)', 'Requeijão cremoso', 'Pão de queijo']) expect(violates(n, r)).toBe(true);
    for (const n of ['Ovo cozido', 'Peito de frango grelhado', 'Leite de coco']) expect(violates(n, r)).toBe(false);
  });
  it('sem glúten barra trigo e parentes, mas aceita arroz, tapioca, cuscuz de milho e pão de queijo', () => {
    const r = ['sem_gluten'];
    for (const n of ['Pão francês', 'Macarrão cozido', 'Aveia em flocos', 'Biscoito cream cracker', 'Pizza (muçarela)', 'Tortilha de trigo (wrap)']) expect(violates(n, r)).toBe(true);
    for (const n of ['Arroz branco cozido', 'Tapioca (goma hidratada)', 'Cuscuz de milho', 'Pão de queijo', 'Batata-doce cozida', 'Ovo cozido']) expect(violates(n, r)).toBe(false);
  });
  it('combina restrições e sem restrição não barra nada', () => {
    expect(violates('Ovo cozido', ['vegetariano', 'sem_lactose'])).toBe(false);
    expect(violates('Queijo minas frescal', ['vegetariano', 'sem_lactose'])).toBe(true);
    expect(violates('Peito de frango grelhado', [])).toBe(false);
  });
  it('lê da conta só chaves válidas e filtra listas', () => {
    expect(normalizeRestrictions(['vegano', 'vegano', 'xis', 3])).toEqual(['vegano']);
    expect(readRestrictions({ dietRestrictions: ['sem_gluten', 'lixo'] })).toEqual(['sem_gluten']);
    expect(readRestrictions({})).toEqual([]);
    const foods = [{ label: 'Ovo cozido' }, { label: 'Peito de frango' }, { ptName: 'Tofu' }];
    expect(filterFoods(foods, ['vegetariano']).map(f => f.label || f.ptName)).toEqual(['Ovo cozido', 'Tofu']);
    expect(filterFoods(foods, [])).toBe(foods);
  });
  it('a base de alimentos tem opções para quem tem restrição (nada de ficar sem sugestão)', () => {
    for (const r of [['vegetariano'], ['vegano'], ['sem_lactose'], ['sem_gluten']]) {
      expect(FOOD_DATABASE.filter(f => !violates(f.ptName, r)).length).toBeGreaterThan(60);
    }
  });
});

describe('refeições sugeridas com restrição', () => {
  const goals = { kcal: 2400, protein: 160, carbs: 250, fat: 70, fiber: 34 };
  const totals = { protein: 0, kcal: 0, carbs: 0, fat: 0 };
  const base = { goals, totals, meta: 'massa', hour: 7, trainingHour: null };

  it('nenhuma refeição sugerida viola a restrição escolhida', () => {
    for (const r of [['vegetariano'], ['vegano'], ['sem_lactose'], ['sem_gluten']]) {
      for (const meal of ['cafe', 'almoco', 'lanche', 'jantar', 'ceia']) {
        const { meals } = suggestGoalMeals({ ...base, meal, restrictions: r });
        for (const m of meals) m.items.forEach(i => expect(violates(i.label, r), `${meal}/${r}: ${i.label}`).toBe(false));
      }
    }
  });
  it('sem restrição o resultado é o de sempre, e vegetariano reduz as opções', () => {
    const all = suggestGoalMeals({ ...base, meal: 'almoco' });
    const veg = suggestGoalMeals({ ...base, meal: 'almoco', restrictions: ['vegetariano'] });
    expect(all.meals.length).toBeGreaterThan(0);
    expect(__TEMPLATES.filter(tp => templateAllowed(tp, ['vegetariano'])).length).toBeLessThan(__TEMPLATES.length);
    expect(veg.meals.length).toBeLessThanOrEqual(all.meals.length);
  });
});

describe('minhas refeições', () => {
  const entries = [
    { label: 'Ovo cozido', icon: '🥚', g: 12.6, kcal: 155, carbs: 1.1, fat: 10.6, fiber: 0, sodium: 124 },
    { label: 'Pão francês', icon: '🥖', g: 4, kcal: 150, carbs: 29, fat: 1.5 },
  ];
  it('cria o combo com nome e itens limpos', () => {
    const { meal } = buildSavedMeal('  Meu café  ', entries, []);
    expect(meal.name).toBe('Meu café');
    expect(meal.items).toHaveLength(2);
    expect(meal.items[0]).toMatchObject({ label: 'Ovo cozido', fiber: 0, sodium: 124 });
    expect(meal.items[1].fiber).toBeUndefined();
    expect(mealTotals(meal.items)).toMatchObject({ kcal: 305 });
  });
  it('recusa nome vazio, repetido, sem alimentos e lista cheia', () => {
    expect(buildSavedMeal('', entries, [])).toEqual({ error: 'name' });
    expect(buildSavedMeal('X', [], [])).toEqual({ error: 'empty' });
    const { meal } = buildSavedMeal('Meu café', entries, []);
    expect(buildSavedMeal('meu CAFÉ', entries, [meal])).toEqual({ error: 'duplicate' });
    const full = Array.from({ length: MAX_SAVED_MEALS }, (_, i) => ({ id: `i${i}`, name: `N${i}`, items: [] }));
    expect(buildSavedMeal('Novo', entries, full)).toEqual({ error: 'limit' });
  });
  it('lê da conta descartando o torto e remove por id', () => {
    const { meal } = buildSavedMeal('Almoço fit', entries, []);
    const list = readSavedMeals({ savedMeals: [meal, { id: 1 }, null, { id: 'x', name: 'Sem itens', items: [] }] });
    expect(list).toHaveLength(1);
    expect(removeSavedMeal(list, meal.id)).toEqual([]);
    expect(readSavedMeals({})).toEqual([]);
  });
});

describe('lista de compras', () => {
  const plan = [
    { name: 'Café', items: [{ label: 'Ovo cozido', amount: '100 g', icon: '🥚' }, { label: 'Pão francês', amount: '50 g' }] },
    { name: 'Almoço', items: [{ label: 'Arroz branco cozido', amount: '150 g' }, { label: 'Frango', amount: '150 g' }, { label: 'Suco da casa', amount: '' }] },
    { name: 'Jantar', items: [{ label: 'arroz branco cozido', amount: '100 g' }, { label: 'Frango', amount: '150 g' }] },
  ];
  it('soma por alimento vezes os dias e conta o que não tem quantidade', () => {
    const items = shoppingItems(plan, 7);
    const by = name => items.find(i => i.label.toLowerCase() === name.toLowerCase());
    expect(by('Arroz branco cozido').grams).toBe(1750);
    expect(by('Frango').grams).toBe(2100);
    expect(by('Suco da casa')).toMatchObject({ grams: 0, unknown: 7 });
  });
  it('formata em g e kg e monta o texto', () => {
    expect(formatGrams(300)).toBe('300 g');
    expect(formatGrams(1750)).toBe('1,75 kg');
    const text = shoppingText(plan, 3);
    expect(text).toContain('🛒 Lista de compras (3 dias)');
    expect(text).toContain('☐ Frango — 900 g');
    expect(text).toContain('☐ Suco da casa — 3× (sem quantidade)');
  });
  it('dias limitados a 1–14 e dieta vazia não gera texto', () => {
    expect(shoppingItems(plan, 99).find(i => i.label === 'Frango').grams).toBe(300 * 14);
    expect(shoppingItems(plan, 0).find(i => i.label === 'Frango').grams).toBe(300);
    expect(shoppingText([], 7)).toBeNull();
  });
});

describe('diário em CSV', () => {
  it('uma linha por alimento, com os opcionais vazios quando faltam', () => {
    const csv = diaryCsv([
      { log_date: '2026-11-29', meal: 'cafe', name: 'Ovo cozido', kcal: 155, protein_g: 12.6, carbs_g: 1.1, fat_g: 10.6, fiber_g: 0, sodium_mg: 124, sugar_g: null, sat_fat_g: null },
      { log_date: '2026-11-29', meal: 'xxx', name: 'Pão; "bom"', kcal: 150, protein_g: 4, carbs_g: 29, fat_g: 1.5 },
    ]);
    const lines = csv.split('\r\n');
    expect(lines[0]).toContain('Data;Refeição;Alimento;Calorias (kcal)');
    expect(lines[1]).toBe('2026-11-29;Café da manhã;Ovo cozido;155;12,6;1,1;10,6;0;124;;;;;;;;;;');
    expect(lines[2]).toContain('Outros;"Pão; ""bom"""');
  });
});

describe('registrar um dia passado', () => {
  it('lista os 30 dias anteriores a hoje', () => {
    const d = pastDates('2026-11-30');
    expect(d).toHaveLength(30);
    expect(d[0]).toBe('2026-11-29');
    expect(d[29]).toBe('2026-10-31');
  });
  it('soma e tira alimentos dos totais, sem ficar negativo', () => {
    const foods = [{ g: 10, kcal: 100, carbs: 5, fat: 2 }, { g: 20, kcal: 200, carbs: 10, fat: 4 }];
    expect(applyFoods({ protein: 5, kcal: 50, carbs: 1, fat: 0 }, foods, 1)).toEqual({ protein: 35, kcal: 350, carbs: 16, fat: 6 });
    expect(applyFoods({ protein: 5, kcal: 50, carbs: 1, fat: 0 }, foods, -1)).toEqual({ protein: 0, kcal: 0, carbs: 0, fat: 0 });
  });
  it('registra no dia certo, guarda os totais e devolve o diário', async () => {
    const out = await addToPastDay('u1', '2026-11-28', [{ label: 'Ovo', icon: '🥚', g: 12, kcal: 150, carbs: 1, fat: 10 }], 'jantar', { protein: 30, kcal: 800, carbs: 90, fat: 20 });
    expect(out.totals).toEqual({ protein: 42, kcal: 950, carbs: 91, fat: 30 });
    expect(out.entries).toHaveLength(1);
    expect(out.entries[0]).toMatchObject({ label: 'Ovo', meal: 'jantar' });
    const tables = h.upsert.mock.calls.map(c => c[0]);
    expect(tables).toContain('nutrition_entries');
    const log = h.upsert.mock.calls.find(c => c[0] === 'protein_logs');
    expect(log[1]).toMatchObject({ user_id: 'u1', log_date: '2026-11-28', amount_g: 42, kcal: 950 });
  });
  it('remove um registro e desce os totais', async () => {
    const added = await addToPastDay('u1', '2026-11-28', [{ label: 'Ovo', g: 12, kcal: 150, carbs: 1, fat: 10 }], 'cafe', { protein: 0, kcal: 0, carbs: 0, fat: 0 });
    const out = await removeFromPastDay('u1', '2026-11-28', added.entries[0], added.totals);
    expect(out.entries).toEqual([]);
    expect(out.totals).toEqual({ protein: 0, kcal: 0, carbs: 0, fat: 0 });
  });
  it('sem rede nos totais, entra na fila para enviar depois', async () => {
    h.upsert.mockImplementation(table => Promise.resolve({ error: table === 'protein_logs' ? new Error('offline') : null }));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await addToPastDay('u1', '2026-11-28', [{ label: 'Ovo', g: 12, kcal: 150, carbs: 1, fat: 10 }], 'cafe', { protein: 0, kcal: 0, carbs: 0, fat: 0 });
    expect(h.enqueue).toHaveBeenCalledWith('nutrition_log', { userId: 'u1', date: '2026-11-28', totals: { protein: 12, kcal: 150, carbs: 1, fat: 10 } });
  });
});
