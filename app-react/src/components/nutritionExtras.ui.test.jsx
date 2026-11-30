// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';

const h = vi.hoisted(() => ({ toast: vi.fn(), past: {}, share: vi.fn() }));

vi.mock('../lib/supabase', () => ({ db: {} }));
vi.mock('../lib/pastDay', async orig => ({
  ...(await orig()),
  loadPastDay: (...a) => h.past.load(...a),
  addToPastDay: (...a) => h.past.add(...a),
  removeFromPastDay: (...a) => h.past.remove(...a),
}));
vi.mock('./FoodSearch', () => ({
  default: ({ onAdd }) => <button type="button" onClick={() => onAdd({ icon: '🥚', label: 'Ovo', g: 12, kcal: 150, carbs: 1, fat: 10 })}>[buscar: Ovo]</button>,
}));
vi.mock('./FreeTextMeal', () => ({
  default: ({ onAdd }) => <button type="button" onClick={() => onAdd([{ label: 'A', g: 1, kcal: 10, carbs: 0, fat: 0 }, { label: 'B', g: 2, kcal: 20, carbs: 0, fat: 0 }])}>[texto livre]</button>,
}));
vi.mock('../lib/planShare', () => ({ sharePlanText: (...a) => h.share(...a) }));

import SavedMeals from './SavedMeals';
import ProfileNutritionSection from './ProfileNutritionSection';
import PastDayLog from './PastDayLog';
import DietPlan from './DietPlan';

beforeEach(() => {
  h.toast.mockReset();
  h.share.mockReset().mockResolvedValue('copied');
  h.past = {
    load: vi.fn().mockResolvedValue({ entries: [], totals: { protein: 0, kcal: 0, carbs: 0, fat: 0 } }),
    add: vi.fn().mockResolvedValue({ entries: [{ id: 'e1', meal: 'almoco', label: 'Ovo', icon: '🥚', g: 12, kcal: 150, carbs: 1, fat: 10 }], totals: { protein: 12, kcal: 150, carbs: 1, fat: 10 } }),
    remove: vi.fn().mockResolvedValue({ entries: [], totals: { protein: 0, kcal: 0, carbs: 0, fat: 0 } }),
  };
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('SavedMeals', () => {
  const entries = [{ id: '1', meal: 'cafe', label: 'Ovo', icon: '🥚', g: 12, kcal: 150, carbs: 1, fat: 10 }];
  const saved = [{ id: 's1', name: 'Meu café', items: [{ label: 'Ovo', icon: '🥚', g: 12, kcal: 150, carbs: 1, fat: 10 }, { label: 'Pão', icon: '🥖', g: 4, kcal: 150, carbs: 29, fat: 1 }] }];

  it('sem combos nem registros na refeição, não aparece', () => {
    const { container } = render(<SavedMeals saved={[]} entries={[]} meal="cafe" mealName="Café da manhã" onAdd={vi.fn()} onChange={vi.fn()} />);
    expect(container.firstChild).toBeNull();
  });

  it('mostra o combo com o total e registra com um toque', () => {
    const onAdd = vi.fn();
    render(<SavedMeals saved={saved} entries={[]} meal="cafe" mealName="Café da manhã" onAdd={onAdd} onChange={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /Meu café · 300 kcal · 16 g/ }));
    expect(onAdd).toHaveBeenCalledWith(saved[0].items, 'Meu café');
  });

  it('salva o que há na refeição, e avisa nome vazio e repetido', () => {
    const onChange = vi.fn();
    render(<SavedMeals saved={saved} entries={entries} meal="cafe" mealName="Café da manhã" onAdd={vi.fn()} onChange={onChange} />);
    fireEvent.click(screen.getByText('💾 Salvar o café da manhã de hoje como minha refeição'));
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(screen.getByRole('alert').textContent).toBe('Dê um nome à refeição.');
    fireEvent.change(screen.getByLabelText('Nome da refeição'), { target: { value: 'meu CAFÉ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(screen.getByRole('alert').textContent).toBe('Você já tem uma refeição com esse nome.');
    fireEvent.change(screen.getByLabelText('Nome da refeição'), { target: { value: 'Só ovo' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(onChange).toHaveBeenCalledWith([saved[0], expect.objectContaining({ name: 'Só ovo', items: [expect.objectContaining({ label: 'Ovo' })] })]);
  });

  it('gerenciar mostra o × e apaga o combo', () => {
    const onChange = vi.fn();
    render(<SavedMeals saved={saved} entries={[]} meal="cafe" mealName="Café da manhã" onAdd={vi.fn()} onChange={onChange} />);
    expect(screen.queryByLabelText('Apagar a refeição "Meu café"')).toBeNull();
    fireEvent.click(screen.getByText('Gerenciar minhas refeições'));
    fireEvent.click(screen.getByLabelText('Apagar a refeição "Meu café"'));
    expect(onChange).toHaveBeenCalledWith([]);
  });
});

describe('ProfileNutritionSection — metas próprias e restrições', () => {
  const calc = { kcal: 2400, protein: 160, carbs: 250, fat: 70 };
  const goals = { ...calc, fiber: 34, sodium: 2000, sugar: 60, satFat: 27 };
  const setup = (md = {}, goalsProp = goals) => {
    const updateProfile = vi.fn().mockResolvedValue({ error: null });
    render(<ProfileNutritionSection goals={goalsProp} calc={calc} user={{ user_metadata: md }} updateProfile={updateProfile} toast={h.toast} />);
    return updateProfile;
  };

  it('sem updateProfile é só leitura', () => {
    render(<ProfileNutritionSection goals={goals} />);
    expect(screen.getByText('2400 kcal')).toBeTruthy();
    expect(screen.queryByText('Minhas metas')).toBeNull();
  });

  it('salva só o que foi preenchido, com a calculada como dica', async () => {
    const updateProfile = setup();
    expect(screen.getByLabelText('Proteína (g)').placeholder).toBe('160');
    fireEvent.change(screen.getByLabelText('Calorias (kcal)'), { target: { value: '2500' } });
    fireEvent.change(screen.getByLabelText('Proteína (g)'), { target: { value: '180' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar metas' }));
    await waitFor(() => expect(updateProfile).toHaveBeenCalledWith({ nutritionGoalOverride: { kcal: 2500, protein: 180 } }));
    expect(h.toast).toHaveBeenCalledWith('✅ Metas salvas');
  });

  it('valor fora do limite avisa o campo e não salva', () => {
    const updateProfile = setup();
    fireEvent.change(screen.getByLabelText('Calorias (kcal)'), { target: { value: '100' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar metas' }));
    expect(screen.getByRole('alert').textContent).toBe('Confira o valor de calorias (kcal).');
    expect(updateProfile).not.toHaveBeenCalled();
  });

  it('"Usar as calculadas" só aparece com meta própria e limpa tudo', async () => {
    const updateProfile = setup({ nutritionGoalOverride: { kcal: 2000 } });
    expect(screen.getByLabelText('Calorias (kcal)').value).toBe('2000');
    fireEvent.click(screen.getByRole('button', { name: 'Usar as calculadas' }));
    await waitFor(() => expect(updateProfile).toHaveBeenCalledWith({ nutritionGoalOverride: null }));
    expect(screen.getByLabelText('Calorias (kcal)').value).toBe('');
  });

  it('restrições: marca e desmarca, e vegano troca o vegetariano', async () => {
    const updateProfile = setup({ dietRestrictions: ['vegetariano', 'sem_gluten'] });
    expect(screen.getByLabelText('Vegetariano (sem carnes e peixes)').checked).toBe(true);
    fireEvent.click(screen.getByLabelText('Vegano (nada de origem animal)'));
    await waitFor(() => expect(updateProfile).toHaveBeenCalledWith({ dietRestrictions: ['sem_gluten', 'vegano'] }));
    fireEvent.click(screen.getByLabelText('Sem glúten (sem trigo, aveia, centeio e cevada)'));
    await waitFor(() => expect(updateProfile).toHaveBeenCalledWith({ dietRestrictions: ['vegetariano'] }));
  });

  it('sem dados do corpo mostra o aviso e ainda deixa definir as metas', () => {
    setup({}, null);
    expect(screen.getByText(/Preencha sexo, idade, peso e altura/)).toBeTruthy();
    expect(screen.getByText('Minhas metas')).toBeTruthy();
  });
});

describe('PastDayLog', () => {
  const setup = () => {
    const onChanged = vi.fn();
    render(<PastDayLog user={{ id: 'u1' }} today="2026-11-30" foods={[]} onChanged={onChanged} toast={h.toast} />);
    return onChanged;
  };

  it('fica fechado até pedir; abre com ontem e carrega o dia', async () => {
    setup();
    expect(h.past.load).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('📅 Registrar um dia anterior'));
    await waitFor(() => expect(h.past.load).toHaveBeenCalledWith('u1', '2026-11-29'));
    expect(await screen.findByText(/Total do dia: 0 kcal/)).toBeTruthy();
  });

  it('registra na refeição escolhida e avisa a tela do total novo', async () => {
    const onChanged = setup();
    fireEvent.click(screen.getByText('📅 Registrar um dia anterior'));
    await screen.findByText(/Total do dia/);
    fireEvent.change(screen.getByLabelText('Dia'), { target: { value: '2026-11-27' } });
    await waitFor(() => expect(h.past.load).toHaveBeenCalledWith('u1', '2026-11-27'));
    fireEvent.change(screen.getByLabelText('Refeição'), { target: { value: 'jantar' } });
    fireEvent.click(screen.getByText('🔎 Buscar alimento'));
    fireEvent.click(screen.getByText('[buscar: Ovo]'));
    await waitFor(() => expect(h.past.add).toHaveBeenCalledWith('u1', '2026-11-27', [expect.objectContaining({ label: 'Ovo' })], 'jantar', { protein: 0, kcal: 0, carbs: 0, fat: 0 }));
    expect(onChanged).toHaveBeenCalledWith('2026-11-27', { protein: 12, kcal: 150, carbs: 1, fat: 10 });
    expect(await screen.findByText(/Total do dia: 150 kcal · 12 g/)).toBeTruthy();
  });

  it('o texto livre registra todos os itens de uma vez e remover tira do dia', async () => {
    const onChanged = setup();
    fireEvent.click(screen.getByText('📅 Registrar um dia anterior'));
    await screen.findByText(/Total do dia/);
    fireEvent.click(screen.getByText('✍️ Escrever o que comi'));
    fireEvent.click(screen.getByText('[texto livre]'));
    await waitFor(() => expect(h.past.add).toHaveBeenCalledWith('u1', '2026-11-29', [expect.objectContaining({ label: 'A' }), expect.objectContaining({ label: 'B' })], 'almoco', expect.anything()));
    fireEvent.click(await screen.findByLabelText('Remover "Ovo"'));
    await waitFor(() => expect(h.past.remove).toHaveBeenCalled());
    expect(onChanged).toHaveBeenLastCalledWith('2026-11-29', { protein: 0, kcal: 0, carbs: 0, fat: 0 });
  });

  it('falha ao registrar avisa e mantém o dia como estava', async () => {
    h.past.add.mockRejectedValue(new Error('x'));
    const onChanged = setup();
    fireEvent.click(screen.getByText('📅 Registrar um dia anterior'));
    await screen.findByText(/Total do dia/);
    fireEvent.click(screen.getByText('🔎 Buscar alimento'));
    fireEvent.click(screen.getByText('[buscar: Ovo]'));
    await waitFor(() => expect(h.toast).toHaveBeenCalledWith('⚠️ Não foi possível registrar'));
    expect(onChanged).not.toHaveBeenCalled();
  });
});

describe('DietPlan — lista de compras', () => {
  const plan = [
    { name: 'Café', items: [{ label: 'Ovo cozido', icon: '🥚', amount: '100 g', g: 12, kcal: 150, carbs: 1, fat: 10 }] },
    { name: 'Almoço', items: [{ label: 'Arroz branco cozido', icon: '🍚', amount: '150 g', g: 4, kcal: 190, carbs: 40, fat: 0 }] },
    { name: 'Jantar', items: [{ label: 'Arroz branco cozido', icon: '🍚', amount: '100 g', g: 3, kcal: 120, carbs: 26, fat: 0 }] },
  ];
  const setup = () => render(<DietPlan plan={plan} foods={[]} onSave={vi.fn()} onClear={vi.fn()} onRegister={vi.fn()} toast={h.toast} />);

  it('soma por alimento e dias, e muda ao trocar os dias', () => {
    setup();
    fireEvent.click(screen.getByText('🛒 Lista de compras'));
    expect(screen.getByText('Ovo cozido — 700 g')).toBeTruthy();
    expect(screen.getByText('Arroz branco cozido — 1,75 kg')).toBeTruthy();
    fireEvent.change(screen.getByRole('combobox'), { target: { value: '2' } });
    expect(screen.getByText('Arroz branco cozido — 500 g')).toBeTruthy();
  });

  it('compartilha o texto e avisa quando só copiou', async () => {
    setup();
    fireEvent.click(screen.getByText('🛒 Lista de compras'));
    fireEvent.click(screen.getByText('📤 Compartilhar ou copiar a lista'));
    await waitFor(() => expect(h.share).toHaveBeenCalledWith(expect.stringContaining('☐ Ovo cozido — 700 g'), 'Lista de compras'));
    expect(h.toast).toHaveBeenCalledWith('📋 Lista copiada');
  });

  it('fecha a lista no mesmo botão', () => {
    setup();
    fireEvent.click(screen.getByText('🛒 Lista de compras'));
    fireEvent.click(screen.getByText('Fechar a lista'));
    expect(screen.queryByText('Ovo cozido — 700 g')).toBeNull();
  });
});
