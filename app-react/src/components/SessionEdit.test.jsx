// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';

const h = vi.hoisted(() => ({ toast: vi.fn(), upsert: vi.fn(), onSaved: vi.fn() }));

vi.mock('../lib/supabase', () => ({ db: { from: () => ({ upsert: (...a) => h.upsert(...a) }) } }));
vi.mock('../context/useAuth', () => ({ useAuth: () => ({ user: { id: 'u1', user_metadata: {} } }) }));
vi.mock('../context/useToast', () => ({ useToast: () => h.toast }));
vi.mock('../lib/workoutHistory', async orig => ({ ...(await orig()), fetchPreviousBests: () => Promise.resolve(new Map()) }));
vi.mock('../data/treinoData', async orig => ({ ...(await orig()), todayDate: () => '2026-11-30' }));

import SessionDetailModal from './SessionDetailModal';

const session = (over = {}) => ({
  id: 'w1', date: '2026-11-20', dayOfWeek: 'Sexta', completed: true, durationSeconds: 3000, doneSets: 1, volume: 480, rating: null, notes: '',
  exercises: [
    { nome: 'Supino', best: { carga: 60, reps: 8, date: '2026-11-20' }, sets: [{ n: 1, reps: 8, carga: 60, done: true }, { n: 2, reps: null, carga: null, done: false }] },
    { nome: 'Esteira', cardio: true, best: null, sets: [{ n: 1, duracao: 20, distancia: 3, done: true }] },
  ],
  ...over,
});

beforeEach(() => {
  h.toast.mockReset();
  h.onSaved.mockReset().mockResolvedValue();
  h.upsert.mockReset().mockResolvedValue({ error: null });
});
afterEach(cleanup);

describe('SessionDetailModal — corrigir treino passado', () => {
  it('sem onSaved, ou no dia de hoje, não oferece a correção', () => {
    const { unmount } = render(<SessionDetailModal session={session()} onClose={() => {}} />);
    expect(screen.queryByText('✏️ Corrigir este treino')).toBeNull();
    unmount();
    render(<SessionDetailModal session={session({ date: '2026-11-30' })} onClose={() => {}} onSaved={h.onSaved} />);
    expect(screen.queryByText('✏️ Corrigir este treino')).toBeNull();
  });

  it('corrige carga, reps e conclusão e grava só o que mudou', async () => {
    render(<SessionDetailModal session={session()} onClose={() => {}} onSaved={h.onSaved} />);
    fireEvent.click(screen.getByText('✏️ Corrigir este treino'));
    // cardio não vira campo: só as 2 séries do Supino
    expect(screen.getAllByPlaceholderText('kg')).toHaveLength(2);
    fireEvent.change(screen.getByLabelText('Carga em kg, Supino, série 1'), { target: { value: '62,5' } });
    fireEvent.change(screen.getByLabelText('Carga em kg, Supino, série 2'), { target: { value: '60' } });
    fireEvent.change(screen.getByLabelText('Repetições, Supino, série 2'), { target: { value: '6' } });
    fireEvent.click(screen.getByLabelText('Série 2 de Supino concluída'));
    fireEvent.click(screen.getByText('Salvar correção'));
    await waitFor(() => expect(h.onSaved).toHaveBeenCalled());
    expect(h.upsert).toHaveBeenCalledWith([
      { workout_id: 'w1', exercise_name: 'Supino', set_number: 1, carga: 62.5, reps: 8, completed: true },
      { workout_id: 'w1', exercise_name: 'Supino', set_number: 2, carga: 60, reps: 6, completed: true },
    ], { onConflict: 'workout_id,exercise_name,set_number' });
    expect(h.toast).toHaveBeenCalledWith('✅ Treino corrigido');
  });

  it('valor inválido avisa e não grava', async () => {
    render(<SessionDetailModal session={session()} onClose={() => {}} onSaved={h.onSaved} />);
    fireEvent.click(screen.getByText('✏️ Corrigir este treino'));
    fireEvent.change(screen.getByLabelText('Repetições, Supino, série 1'), { target: { value: 'oito' } });
    fireEvent.click(screen.getByText('Salvar correção'));
    expect(h.toast).toHaveBeenCalledWith('Confira as repetições de Supino, série 1.');
    expect(h.upsert).not.toHaveBeenCalled();
  });

  it('erro do banco avisa e mantém a edição aberta', async () => {
    h.upsert.mockResolvedValue({ error: new Error('rls') });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    render(<SessionDetailModal session={session()} onClose={() => {}} onSaved={h.onSaved} />);
    fireEvent.click(screen.getByText('✏️ Corrigir este treino'));
    fireEvent.change(screen.getByLabelText('Carga em kg, Supino, série 1'), { target: { value: '70' } });
    fireEvent.click(screen.getByText('Salvar correção'));
    await waitFor(() => expect(h.toast).toHaveBeenCalledWith('⚠️ Não consegui salvar a correção'));
    expect(h.onSaved).not.toHaveBeenCalled();
    expect(screen.getByText('Salvar correção')).toBeTruthy();
  });

  it('cancelar volta à leitura sem gravar', () => {
    render(<SessionDetailModal session={session()} onClose={() => {}} onSaved={h.onSaved} />);
    fireEvent.click(screen.getByText('✏️ Corrigir este treino'));
    fireEvent.click(screen.getByText('Cancelar'));
    expect(screen.getByText('✏️ Corrigir este treino')).toBeTruthy();
    expect(h.upsert).not.toHaveBeenCalled();
  });
});
