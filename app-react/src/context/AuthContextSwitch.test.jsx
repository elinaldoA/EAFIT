// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';

const { mockAuth, apart, held } = vi.hoisted(() => ({
  mockAuth: {
    getSession: vi.fn(), getUser: vi.fn(), onAuthStateChange: vi.fn(), setSession: vi.fn(), signOut: vi.fn(), updateUser: vi.fn(), verifyOtp: vi.fn(),
  },
  apart: vi.fn(),
  held: vi.fn(),
}));

vi.mock('../lib/supabase', () => ({ db: { auth: mockAuth, functions: { invoke: vi.fn() } } }));
vi.mock('../lib/linkSession', () => ({ verifyLinkApart: apart }));
vi.mock('../lib/urlSession', () => ({ storedUser: () => ({ id: 'u1' }), takeHeldSession: held }));
vi.mock('../lib/adminGuard', () => ({ isAdminAccount: () => Promise.resolve(false) }));
vi.mock('../lib/accountStatus', () => ({ isAccountDeactivated: () => Promise.resolve(false) }));
vi.mock('../lib/deviceNotices', () => ({ releaseDeviceNotices: vi.fn() }));
vi.mock('../lib/profileSync', () => ({ syncLocalProfile: () => Promise.resolve(null) }));
vi.mock('../lib/friends', () => ({ syncShareKinds: vi.fn() }));

import { AuthProvider } from './AuthContext';

const current = { user: { id: 'u1', email: 'eu@eafit.com' } };
const other = { user: { id: 'u2', email: 'outro@x.com' }, access_token: 'a', refresh_token: 'r' };
const discard = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  window.history.replaceState(null, '', '/app/');
  held.mockReturnValue(null);
  mockAuth.getSession.mockResolvedValue({ data: { session: current } });
  mockAuth.onAuthStateChange.mockReturnValue({ data: { subscription: { unsubscribe: vi.fn() } } });
  mockAuth.setSession.mockResolvedValue({ error: null });
  apart.mockResolvedValue({ error: null, session: other, discard });
});
afterEach(cleanup);

const emailLink = () => window.history.replaceState(null, '', '/app/?token_hash=abc&type=recovery');

describe('link de outra conta', () => {
  it('pergunta antes e mantém a conta atual quando recusado', async () => {
    emailLink();
    render(<AuthProvider />);
    fireEvent.click(await screen.findByRole('button', { name: 'Continuar na conta atual' }));
    await waitFor(() => expect(discard).toHaveBeenCalled());
    expect(mockAuth.setSession).not.toHaveBeenCalled();
    expect(mockAuth.verifyOtp).not.toHaveBeenCalled();
  });

  it('troca depois de confirmado', async () => {
    emailLink();
    render(<AuthProvider />);
    fireEvent.click(await screen.findByRole('button', { name: 'Entrar como outro@x.com' }));
    await waitFor(() => expect(mockAuth.setSession).toHaveBeenCalledWith({ access_token: 'a', refresh_token: 'r' }));
  });

  it('sessão vinda no endereço também pergunta', async () => {
    held.mockReturnValue({ access_token: 'a', refresh_token: 'r', type: '' });
    mockAuth.getUser.mockResolvedValue({ data: { user: other.user }, error: null });
    render(<AuthProvider />);
    expect(await screen.findByRole('dialog')).toBeTruthy();
    expect(mockAuth.setSession).not.toHaveBeenCalled();
  });
});
