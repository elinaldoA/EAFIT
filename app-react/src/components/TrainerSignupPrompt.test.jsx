// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';

const h = vi.hoisted(() => ({ api: {}, auth: {} }));
vi.mock('../lib/supabase', () => ({ db: {} }));
vi.mock('../lib/trainerRequest', async (importActual) => ({
  ...(await importActual()),
  fetchMyTrainerRequest: (...a) => h.api.fetchMyTrainerRequest(...a),
  requestTrainerAccess: (...a) => h.api.requestTrainerAccess(...a),
}));
vi.mock('../context/useAuth', () => ({ useAuth: () => h.auth }));
vi.mock('../context/useToast', () => ({ useToast: () => vi.fn() }));

import TrainerSignupPrompt from './TrainerSignupPrompt';
import { markWelcomeWorkout } from '../lib/welcomeWorkout';

const trainerUser = (extra = {}) => ({ id: 'u1', email_confirmed_at: '2026-12-01T10:00:00Z', user_metadata: { signupRole: 'trainer' }, ...extra });

beforeEach(() => {
  localStorage.clear();
  h.api = { fetchMyTrainerRequest: vi.fn().mockResolvedValue(null), requestTrainerAccess: vi.fn().mockResolvedValue() };
  h.auth = { user: trainerUser(), updateProfile: vi.fn().mockResolvedValue({}) };
});
afterEach(cleanup);

describe('TrainerSignupPrompt', () => {
  it('sem signupRole não pergunta nada nem consulta o banco', async () => {
    h.auth.user = trainerUser({ user_metadata: { personal: 'ABC123' } });
    render(<TrainerSignupPrompt />);
    await Promise.resolve();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(h.api.fetchMyTrainerRequest).not.toHaveBeenCalled();
  });

  it('e-mail ainda não confirmado: espera', async () => {
    h.auth.user = trainerUser({ email_confirmed_at: null });
    render(<TrainerSignupPrompt />);
    await Promise.resolve();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(h.api.fetchMyTrainerRequest).not.toHaveBeenCalled();
  });

  it('sem pedido: abre o formulário; enviar limpa a chave e mostra "em análise"', async () => {
    h.api.fetchMyTrainerRequest.mockResolvedValueOnce(null).mockResolvedValueOnce(null).mockResolvedValue({ status: 'pendente', cref: '012345-G/SP', created_at: '2026-12-22T10:00:00Z' });
    render(<TrainerSignupPrompt />);
    fireEvent.change(await screen.findByLabelText('Nome completo (como no CREF)'), { target: { value: 'Ana Souza' } });
    fireEvent.change(screen.getByLabelText('CREF'), { target: { value: '12345 g sp' } });
    fireEvent.click(screen.getByText('Pedir acesso de personal'));
    await waitFor(() => expect(h.api.requestTrainerAccess).toHaveBeenCalledWith('Ana Souza', '012345-G/SP', ''));
    await waitFor(() => expect(h.auth.updateProfile).toHaveBeenCalledWith({ signupRole: null }));
    expect(await screen.findByText(/Pedido em análise \(CREF 012345-G\/SP\)/)).toBeTruthy();
    expect(screen.getByText(/Enviado em/)).toBeTruthy();
    expect(screen.getByRole('dialog')).toBeTruthy();
  });

  it('"Agora não" fecha e limpa a chave', async () => {
    render(<TrainerSignupPrompt />);
    fireEvent.click(await screen.findByText('Agora não'));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(h.auth.updateProfile).toHaveBeenCalledWith({ signupRole: null });
  });

  it('quem já tem pedido ou é personal só tem a chave limpa, sem diálogo', async () => {
    h.api.fetchMyTrainerRequest.mockResolvedValue({ status: 'recusado', reason: 'x' });
    render(<TrainerSignupPrompt />);
    await waitFor(() => expect(h.auth.updateProfile).toHaveBeenCalledWith({ signupRole: null }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('sem rede não abre nem limpa (pergunta na próxima abertura)', async () => {
    h.api.fetchMyTrainerRequest.mockRejectedValue(new Error('offline'));
    render(<TrainerSignupPrompt />);
    await waitFor(() => expect(h.api.fetchMyTrainerRequest).toHaveBeenCalled());
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(h.auth.updateProfile).not.toHaveBeenCalled();
  });

  it('espera o cartão "Seu plano está pronto" sair antes de abrir', async () => {
    markWelcomeWorkout('u1');
    render(<TrainerSignupPrompt />);
    await new Promise(r => setTimeout(r, 50));
    expect(h.api.fetchMyTrainerRequest).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
