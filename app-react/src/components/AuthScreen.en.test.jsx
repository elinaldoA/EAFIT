// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';

vi.mock('../context/useAuth', () => ({
  useAuth: () => ({ login: vi.fn(), signup: vi.fn(), requestPasswordReset: vi.fn(), resendConfirmation: vi.fn() }),
}));
vi.mock('../lib/pageVisits', () => ({ recordVisit: vi.fn() }));

afterEach(() => { cleanup(); localStorage.clear(); vi.resetModules(); });

describe('AuthScreen em inglês', () => {
  it('mostra a tela de acesso traduzida e o seletor de idioma', async () => {
    localStorage.setItem('app_lang', 'en');
    vi.resetModules();
    const { default: AuthScreen } = await import('./AuthScreen');
    render(<AuthScreen />);
    expect(screen.getByRole('heading', { name: 'Create account' })).toBeTruthy();
    expect(screen.getByText('Your workout plan ready in a few minutes')).toBeTruthy();
    expect(screen.getByRole('link', { name: /Meet the app/ })).toBeTruthy();
    expect(screen.getByLabelText('Language')).toBeTruthy();
    expect(document.documentElement.lang).toBe('en-US');
  });

  it('escolha de tipo de conta em inglês', async () => {
    localStorage.setItem('app_lang', 'en');
    vi.resetModules();
    const { default: AuthScreen } = await import('./AuthScreen');
    render(<AuthScreen />);
    expect(screen.getByRole('radiogroup', { name: 'Account type' })).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'I am a client' })).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'I am a trainer' })).toBeTruthy();
  });

  it('sem conexão mostra a faixa em inglês', async () => {
    localStorage.setItem('app_lang', 'en');
    vi.resetModules();
    const spy = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const { default: AuthScreen } = await import('./AuthScreen');
    render(<AuthScreen />);
    expect(screen.getByText('No connection')).toBeTruthy();
    expect(screen.getByText(/Creating an account and signing in need internet\./)).toBeTruthy();
    spy.mockRestore();
  });

  it('link de esporte ainda não liberado: aviso em inglês no cadastro', async () => {
    localStorage.setItem('app_lang', 'en');
    localStorage.setItem('eafit_sport_pref', JSON.stringify({ id: 'caminhada', at: Date.now() }));
    vi.resetModules();
    const { default: AuthScreen } = await import('./AuthScreen');
    render(<AuthScreen />);
    expect(screen.getByText('Walking opens on Jan 1. For now, you will be signed up for Weight training.')).toBeTruthy();
    expect(localStorage.getItem('eafit_sport_pref')).not.toBeNull();
  });
});
