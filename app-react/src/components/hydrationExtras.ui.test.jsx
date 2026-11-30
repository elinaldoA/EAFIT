// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';

const h = vi.hoisted(() => ({ search: vi.fn(), year: vi.fn() }));
vi.mock('../lib/supabase', () => ({ db: {} }));
vi.mock('./Skeleton', () => ({ default: () => <div data-testid="skeleton" /> }));
vi.mock('../lib/workoutHistory', async importActual => ({
  ...(await importActual()),
  searchExerciseHistory: (...a) => h.search(...a),
  fetchYearOverview: (...a) => h.year(...a),
}));

import { WaterCustomAdd, WaterPastDay, WaterSettings } from './WaterTools';
import { ExerciseSearch, YearView } from './HistoryTools';
import DayGlance from './DayGlance';
import { readWaterPrefs, markTrained } from '../lib/waterPlus';
import { todayDate, waterStorageKey } from '../data/treinoData';

beforeEach(() => { localStorage.clear(); h.search.mockReset(); h.year.mockReset(); vi.spyOn(console, 'error').mockImplementation(() => {}); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('WaterCustomAdd', () => {
  it('adiciona o valor digitado com a bebida escolhida e limpa o campo', () => {
    const onAdd = vi.fn();
    render(<WaterCustomAdd bottleMl={null} onAdd={onAdd} onSaveBottle={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('Quantidade em ml'), { target: { value: '350' } });
    fireEvent.change(screen.getByLabelText('Bebida'), { target: { value: 'cafe' } });
    fireEvent.click(screen.getByText('Adicionar'));
    expect(onAdd).toHaveBeenCalledWith(350, 'cafe');
    expect(screen.getByLabelText('Quantidade em ml').value).toBe('');
  });
  it('valor fora do limite: mensagem e nada é adicionado', () => {
    const onAdd = vi.fn();
    render(<WaterCustomAdd bottleMl={null} onAdd={onAdd} onSaveBottle={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('Quantidade em ml'), { target: { value: '10' } });
    fireEvent.click(screen.getByText('Adicionar'));
    expect(onAdd).not.toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toBe('Informe de 50 a 3000 ml.');
  });
  it('salva o valor como minha garrafa, e o texto muda quando já existe uma', () => {
    const onSaveBottle = vi.fn();
    const { rerender } = render(<WaterCustomAdd bottleMl={null} onAdd={vi.fn()} onSaveBottle={onSaveBottle} />);
    fireEvent.change(screen.getByLabelText('Quantidade em ml'), { target: { value: '650' } });
    fireEvent.click(screen.getByText('🧴 Salvar o valor como minha garrafa'));
    expect(onSaveBottle).toHaveBeenCalledWith(650);
    rerender(<WaterCustomAdd bottleMl={650} onAdd={vi.fn()} onSaveBottle={onSaveBottle} />);
    expect(screen.getByText('Trocar minha garrafa (650 ml) pelo valor acima')).toBeTruthy();
  });
});

describe('WaterPastDay', () => {
  const days = [{ date: '2026-10-05', ml: 1200 }, { date: '2026-10-04', ml: 0 }];
  it('começa fechado; abre, mostra o total atual e salva o total do dia escolhido', async () => {
    const onSave = vi.fn().mockResolvedValue();
    render(<WaterPastDay days={days} onSave={onSave} />);
    fireEvent.click(screen.getByText('📅 Registrar a água de um dia anterior'));
    expect(screen.getByText(/Agora: 1200 ml/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Dia'), { target: { value: '2026-10-04' } });
    expect(screen.getByText(/Agora: 0 ml/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Total do dia em ml'), { target: { value: '2000' } });
    fireEvent.click(screen.getByText('Salvar'));
    await waitFor(() => expect(onSave).toHaveBeenCalledWith('2026-10-04', 2000));
  });
  it('aceita 0 para zerar e recusa valores fora do limite', async () => {
    const onSave = vi.fn().mockResolvedValue();
    render(<WaterPastDay days={days} onSave={onSave} />);
    fireEvent.click(screen.getByText('📅 Registrar a água de um dia anterior'));
    fireEvent.change(screen.getByLabelText('Total do dia em ml'), { target: { value: '5' } });
    fireEvent.click(screen.getByText('Salvar'));
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Total do dia em ml'), { target: { value: '0' } });
    fireEvent.click(screen.getByText('Salvar'));
    await waitFor(() => expect(onSave).toHaveBeenCalledWith('2026-10-05', 0));
  });
});

describe('WaterSettings', () => {
  it('cada ajuste salva o campo certo', () => {
    const onSave = vi.fn();
    render(<WaterSettings prefs={readWaterPrefs({})} onSave={onSave} />);
    fireEvent.click(screen.getByLabelText(/Mais 500 ml na meta/));
    expect(onSave).toHaveBeenLastCalledWith({ waterTrainingBonus: false });
    fireEvent.change(screen.getByLabelText('Lembrar a partir das'), { target: { value: '8' } });
    expect(onSave).toHaveBeenLastCalledWith({ waterFrom: 8 });
    fireEvent.change(screen.getByLabelText('até as'), { target: { value: '' } });
    expect(onSave).toHaveBeenLastCalledWith({ waterTo: null });
    fireEvent.click(screen.getByLabelText(/Só avisar se eu estiver atrás do ritmo/));
    expect(onSave).toHaveBeenLastCalledWith({ waterOnlyBehind: true });
  });
});

describe('ExerciseSearch', () => {
  it('busca depois de uma pausa na digitação e abre o treino do dia ao tocar', async () => {
    h.search.mockResolvedValue([
      { date: '2026-09-20', exercise: 'Supino reto', sets: 3, carga: 72.5, reps: 5 },
      { date: '2026-09-01', exercise: 'Flexão', sets: 2, carga: null, reps: 15 },
    ]);
    const onPick = vi.fn();
    render(<ExerciseSearch userId="u1" onPick={onPick} />);
    fireEvent.change(screen.getByLabelText('Buscar exercício no histórico'), { target: { value: 'sup' } });
    expect(await screen.findByText('Supino reto')).toBeTruthy();
    expect(h.search).toHaveBeenCalledWith('u1', 'sup');
    expect(screen.getByText('72,5 kg × 5')).toBeTruthy();
    expect(screen.getByText('15 reps')).toBeTruthy();
    fireEvent.click(screen.getByText('Supino reto'));
    expect(onPick).toHaveBeenCalledWith('2026-09-20');
  });
  it('uma letra só: pede mais e não consulta; sem resultado e erro têm mensagem', async () => {
    h.search.mockResolvedValue([]);
    render(<ExerciseSearch userId="u1" onPick={vi.fn()} />);
    const input = screen.getByLabelText('Buscar exercício no histórico');
    fireEvent.change(input, { target: { value: 's' } });
    expect(screen.getByText('Digite ao menos 2 letras.')).toBeTruthy();
    expect(h.search).not.toHaveBeenCalled();
    fireEvent.change(input, { target: { value: 'zzz' } });
    expect(await screen.findByText('Nenhum treino com esse exercício.')).toBeTruthy();
    h.search.mockRejectedValue(new Error('x'));
    fireEvent.change(input, { target: { value: 'aaa' } });
    expect(await screen.findByText('Não foi possível buscar agora.')).toBeTruthy();
  });
});

describe('YearView', () => {
  const months = Array.from({ length: 12 }, (_, i) => ({ treinos: i === 2 ? 8 : 0, seconds: i === 2 ? 7200 : 0 }));
  it('mostra o total do ano, abre o mês tocado e navega entre anos sem passar do atual', async () => {
    h.year.mockResolvedValue(months);
    const onPickMonth = vi.fn();
    const onYear = vi.fn();
    render(<YearView userId="u1" year={2026} onYear={onYear} onPickMonth={onPickMonth} maxYear={2026} />);
    expect(await screen.findByText(/8 treinos concluídos em 2026/)).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Março: 8 treinos'));
    expect(onPickMonth).toHaveBeenCalledWith(2);
    expect(screen.getByLabelText('Próximo ano').disabled).toBe(true);
    fireEvent.click(screen.getByLabelText('Ano anterior'));
    expect(onYear).toHaveBeenCalledWith(2025);
  });
  it('falha ao carregar: mensagem', async () => {
    h.year.mockRejectedValue(new Error('x'));
    render(<YearView userId="u1" year={2026} onYear={vi.fn()} onPickMonth={vi.fn()} maxYear={2026} />);
    expect(await screen.findByText('Não foi possível carregar o ano.')).toBeTruthy();
  });
});

describe('DayGlance (Início → Hoje)', () => {
  const user = { user_metadata: { peso: 70, sexo: 'M', idade: 30, altura: 175, meta: 'massa', weeklyGoal: 4 } };
  it('água, proteína e treino do dia, com a meta de água subindo depois do treino', () => {
    localStorage.setItem(waterStorageKey(), '1000');
    localStorage.setItem(`nutricao_${todayDate()}`, JSON.stringify({ protein: 80, kcal: 1500, carbs: 100, fat: 40 }));
    const workouts = [{ completed: true, workout_date: todayDate() }];
    const { rerender } = render(<DayGlance user={user} workouts={[]} weeklyGoal={4} weekDone={2} />);
    expect(screen.getByText('1,0 L')).toBeTruthy();
    expect(screen.getByText('de 2,5 L')).toBeTruthy();
    expect(screen.getByText('80 g')).toBeTruthy();
    expect(screen.getByText('Ainda não')).toBeTruthy();
    expect(screen.getByText('2 de 4 na semana')).toBeTruthy();
    markTrained(todayDate());
    rerender(<DayGlance user={user} workouts={workouts} weeklyGoal={4} weekDone={3} />);
    expect(screen.getByText('Feito ✓')).toBeTruthy();
    expect(screen.getByText('de 3,0 L')).toBeTruthy();
  });
  it('sem dados do corpo, a proteína não aparece; sem meta semanal, só o treino de hoje', () => {
    render(<DayGlance user={{ user_metadata: {} }} workouts={[]} weeklyGoal={0} weekDone={0} />);
    expect(screen.queryByText('Proteína')).toBeNull();
    expect(screen.queryByText(/na semana/)).toBeNull();
    expect(screen.getByText('Ainda não')).toBeTruthy();
  });
});
