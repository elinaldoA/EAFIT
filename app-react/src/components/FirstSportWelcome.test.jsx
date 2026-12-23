// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import FirstSportWelcome from './FirstSportWelcome';
import { markWelcomeWorkout, hasWelcomeWorkout } from '../lib/welcomeWorkout';

beforeEach(() => localStorage.clear());
afterEach(cleanup);

describe('FirstSportWelcome (cartão final de Corrida e Caminhada)', () => {
  it('sem a marca do cadastro não aparece', () => {
    render(<FirstSportWelcome sportId="corrida" userId="u1" onNavigate={() => {}} />);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('corrida: leva a gravar a primeira corrida e some de vez', () => {
    markWelcomeWorkout('u1');
    const go = vi.fn();
    render(<FirstSportWelcome sportId="corrida" userId="u1" onNavigate={go} />);
    expect(screen.getByRole('dialog', { name: /Tudo pronto para correr/ })).toBeTruthy();
    expect(screen.queryByText(/Seu plano está pronto/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Gravar minha primeira corrida' }));
    expect(go).toHaveBeenCalledWith('gravar');
    expect(hasWelcomeWorkout('u1')).toBe(false);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('caminhada: leva à aba de caminhar; "Agora não" só fecha', () => {
    markWelcomeWorkout('u1');
    const go = vi.fn();
    const { unmount } = render(<FirstSportWelcome sportId="caminhada" userId="u1" onNavigate={go} />);
    expect(screen.getByRole('button', { name: 'Gravar minha primeira caminhada' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Agora não' }));
    expect(go).not.toHaveBeenCalled();
    expect(hasWelcomeWorkout('u1')).toBe(false);
    unmount();
  });

  it('esporte sem texto próprio (musculação) não abre', () => {
    markWelcomeWorkout('u1');
    render(<FirstSportWelcome sportId="musculacao" userId="u1" onNavigate={() => {}} />);
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
