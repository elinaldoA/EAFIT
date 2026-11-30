// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';

const h = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock('../lib/supabase', () => ({ db: { rpc: (...a) => h.rpc(...a) } }));
vi.mock('../components/Skeleton', () => ({ default: () => <div data-testid="skeleton" /> }));

import ClientNutrition from './ClientNutrition';
import { summarizeNutrition, fetchClientNutrition, setShareNutrition, fetchShareNutrition } from '../lib/trainerNutrition';

const CLIENT = { id: 'c1', name: 'Ana' };
const DATA = {
  shared: true,
  profile: { sexo: 'F', idade: '30', peso: '60', altura: '165', meta: 'saude', weeklyGoal: '3', dietRestrictions: ['vegano', 'x'], nutritionGoalOverride: { kcal: 2000, protein: 100 } },
  days: [
    { d: '2026-10-05', kcal: 1800, protein: 90, carbs: 200, fat: 60 },
    { d: '2026-10-06', kcal: 2200, protein: 110, carbs: 250, fat: 70 },
    { d: '2026-10-07', kcal: 0, protein: 0, carbs: 0, fat: 0 },
  ],
  entries: [{ d: '2026-10-06', meal: 'almoco', name: 'Arroz e feijão', kcal: 600, protein: 20 }],
};

beforeEach(() => { h.rpc.mockReset(); vi.spyOn(console, 'error').mockImplementation(() => {}); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('summarizeNutrition', () => {
  it('usa metas próprias, ignora dias vazios e calcula médias e %', () => {
    const s = summarizeNutrition(DATA);
    expect(s.goals.kcal).toBe(2000);
    expect(s.goals.protein).toBe(100);
    expect(s.loggedDays).toBe(2);
    expect(s.avgKcal).toBe(2000);
    expect(s.avgProtein).toBe(100);
    expect(s.days[0].date).toBe('2026-10-06');
    expect(s.days[0].kcalPct).toBe(110);
    expect(s.restrictions).toEqual(['vegano']);
    expect(s.entriesByDate['2026-10-06']).toHaveLength(1);
  });
  it('sem dados do corpo nem metas próprias: sem metas e sem %', () => {
    const s = summarizeNutrition({ shared: true, profile: {}, days: [{ d: '2026-10-06', kcal: 500, protein: 20 }] });
    expect(s.goals).toBeNull();
    expect(s.days[0].kcalPct).toBeNull();
  });
});

describe('lib/trainerNutrition', () => {
  it('chama as funções certas do banco', async () => {
    h.rpc.mockResolvedValue({ data: true, error: null });
    expect(await fetchShareNutrition()).toBe(true);
    await setShareNutrition(1);
    expect(h.rpc).toHaveBeenCalledWith('set_share_nutrition', { p_share: true });
    h.rpc.mockResolvedValue({ data: null, error: null });
    expect(await fetchClientNutrition('c1')).toEqual({ shared: false });
    expect(h.rpc).toHaveBeenLastCalledWith('trainer_client_nutrition', { p_client: 'c1' });
    h.rpc.mockResolvedValue({ data: null, error: new Error('x') });
    await expect(setShareNutrition(true)).rejects.toThrow();
  });
});

describe('ClientNutrition', () => {
  it('mostra o esqueleto enquanto carrega', () => {
    h.rpc.mockReturnValue(new Promise(() => {}));
    render(<ClientNutrition client={CLIENT} />);
    expect(screen.getByTestId('skeleton')).toBeTruthy();
  });
  it('aluno que não compartilhou: mensagem de privacidade', async () => {
    h.rpc.mockResolvedValue({ data: { shared: false }, error: null });
    render(<ClientNutrition client={CLIENT} />);
    expect(await screen.findByText('Ana não compartilhou a alimentação com você.')).toBeTruthy();
  });
  it('falha ao carregar: mensagem de erro', async () => {
    h.rpc.mockResolvedValue({ data: null, error: new Error('x') });
    render(<ClientNutrition client={CLIENT} />);
    expect(await screen.findByText('Não foi possível carregar a alimentação agora.')).toBeTruthy();
  });
  it('compartilhado: metas, resumo, dias e alimentos', async () => {
    h.rpc.mockResolvedValue({ data: DATA, error: null });
    render(<ClientNutrition client={CLIENT} />);
    expect(await screen.findByText(/Metas: 2000 kcal · 100 g de proteína/)).toBeTruthy();
    expect(screen.getByText('2 dias registrados nos últimos 14')).toBeTruthy();
    expect(screen.getByText('2200 kcal (110%)')).toBeTruthy();
    expect(screen.getByText('Arroz e feijão')).toBeTruthy();
    expect(screen.getByText(/Vegano/)).toBeTruthy();
  });
  it('compartilhado mas sem registros', async () => {
    h.rpc.mockResolvedValue({ data: { shared: true, profile: {}, days: [], entries: [] }, error: null });
    render(<ClientNutrition client={CLIENT} />);
    expect(await screen.findByText('Nenhum dia registrado nos últimos 14 dias.')).toBeTruthy();
  });
});
