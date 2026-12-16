// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { WalkGoalSection, WalkPrefsSection, WalkShortcuts } from './WalkProfile';
import { readStepGoal, WALK_AUTOPAUSE_KEY } from './walks';

vi.mock('../../lib/appNav', () => ({ goTo: vi.fn() }));
import { goTo } from '../../lib/appNav';

beforeEach(() => { localStorage.clear(); goTo.mockClear(); });
afterEach(cleanup);

describe('Perfil do Walk', () => {
  it('salva a meta diária de passos', () => {
    const onSaved = vi.fn();
    render(<WalkGoalSection goal={8000} onSaved={onSaved} />);
    fireEvent.change(screen.getByLabelText('Passos por dia'), { target: { value: '10000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar meta' }));
    expect(readStepGoal()).toBe(10000);
    expect(onSaved).toHaveBeenCalledWith(10000);
  });

  it('recusa meta fora de 1.000 a 50.000', () => {
    const onSaved = vi.fn();
    render(<WalkGoalSection goal={8000} onSaved={onSaved} />);
    fireEvent.change(screen.getByLabelText('Passos por dia'), { target: { value: '200' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar meta' }));
    expect(onSaved).not.toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toMatch(/1\.000 e 50\.000/);
  });

  it('liga e desliga a pausa automática no aparelho', () => {
    render(<WalkPrefsSection />);
    const box = screen.getByLabelText(/Pausa automática/);
    expect(box.checked).toBe(true);
    fireEvent.click(box);
    expect(localStorage.getItem(WALK_AUTOPAUSE_KEY)).toBe('off');
  });

  it('os atalhos levam às abas do Walk', () => {
    render(<WalkShortcuts />);
    fireEvent.click(screen.getByText('Minhas rotas'));
    fireEvent.click(screen.getByText('Zonas de privacidade'));
    fireEvent.click(screen.getByText('Medalhas e desafios'));
    expect(goTo.mock.calls.map(c => c[0].tab)).toEqual(['caminhar', 'voce', 'desafios']);
  });
});
