// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';

const { mockAuth, apart } = vi.hoisted(() => ({
  mockAuth: { getSession: vi.fn(), onAuthStateChange: vi.fn(), setSession: vi.fn(), signOut: vi.fn(), verifyOtp: vi.fn(), mfa: {} },
  apart: vi.fn(),
}));

vi.mock('../lib/supabase', () => ({
  db: {
    auth: mockAuth,
    from: () => ({ select: () => ({ eq: () => ({ single: () => Promise.resolve({ data: { is_admin: false } }) }) }) }),
  },
}));
vi.mock('../lib/linkSession', () => ({ verifyLinkApart: apart }));

import { AdminAuthProvider } from './AdminAuthContext';

const current = { user: { id: 'u1', email: 'eu@eafit.com' } };
const other = { user: { id: 'u2', email: 'outro@x.com' }, access_token: 'a', refresh_token: 'r' };
const discard = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.setItem('eafit-admin-auth', JSON.stringify(current));
  window.history.replaceState(null, '', '/admin/?token_hash=abc&type=recovery');
  mockAuth.getSession.mockResolvedValue({ data: { session: current } });
  mockAuth.onAuthStateChange.mockReturnValue({ data: { subscription: { unsubscribe: vi.fn() } } });
  mockAuth.setSession.mockResolvedValue({ error: null });
  mockAuth.signOut.mockResolvedValue({});
  apart.mockResolvedValue({ error: null, session: other, discard });
});
afterEach(cleanup);

describe('link de outra conta no painel', () => {
  it('pergunta antes e mantém a conta atual quando recusado', async () => {
    render(<AdminAuthProvider />);
    fireEvent.click(await screen.findByRole('button', { name: 'Continuar na conta atual' }));
    await waitFor(() => expect(discard).toHaveBeenCalled());
    expect(mockAuth.setSession).not.toHaveBeenCalled();
    expect(mockAuth.verifyOtp).not.toHaveBeenCalled();
  });

  it('troca depois de confirmado', async () => {
    render(<AdminAuthProvider />);
    fireEvent.click(await screen.findByRole('button', { name: 'Entrar como outro@x.com' }));
    await waitFor(() => expect(mockAuth.setSession).toHaveBeenCalledWith({ access_token: 'a', refresh_token: 'r' }));
  });
});
