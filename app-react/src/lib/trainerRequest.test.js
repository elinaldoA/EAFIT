// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';

const rpc = vi.hoisted(() => vi.fn());
vi.mock('./supabase', () => ({ db: { rpc } }));

import {
  friendlyTrainerRequestError, fetchMyTrainerRequest, requestTrainerAccess, wantsTrainerSignup,
  rememberSignupRole, pendingSignupRole, clearPendingSignupRole,
} from './trainerRequest';

beforeEach(() => { rpc.mockReset(); localStorage.clear(); });

describe('friendlyTrainerRequestError', () => {
  it.each([
    ['invalid_cref', /CREF inválido/],
    ['invalid_name', /nome completo/],
    ['already_pending', /em análise/],
    ['already_trainer', /já está liberado/],
    ['not_authorized', /Entre de novo/],
    ['rate_limited', /Muitas tentativas/],
    ['email_not_confirmed', /Confirme seu e-mail/],
  ])('traduz %s', (code, re) => {
    expect(friendlyTrainerRequestError(new Error(`P0001: ${code}`))).toMatch(re);
  });

  it('erro desconhecido cai na mensagem geral', () => {
    expect(friendlyTrainerRequestError(new Error('boom'))).toBe('Não foi possível concluir. Tente de novo.');
    expect(friendlyTrainerRequestError(null)).toBe('Não foi possível concluir. Tente de novo.');
  });
});

describe('chamadas', () => {
  it('fetchMyTrainerRequest devolve null quando não há pedido e propaga erro', async () => {
    rpc.mockResolvedValueOnce({ data: null, error: null });
    expect(await fetchMyTrainerRequest()).toBeNull();
    rpc.mockResolvedValueOnce({ data: null, error: new Error('x') });
    await expect(fetchMyTrainerRequest()).rejects.toThrow('x');
  });

  it('requestTrainerAccess manda nome, CREF e nota', async () => {
    rpc.mockResolvedValue({ error: null });
    await requestTrainerAccess('Ana Souza', '012345-G/SP');
    expect(rpc).toHaveBeenCalledWith('request_trainer_access', { p_name: 'Ana Souza', p_cref: '012345-G/SP', p_note: '' });
  });
});

describe('Sou personal no cadastro', () => {
  it('wantsTrainerSignup lê só signupRole (a chave personal é o código de convite)', () => {
    expect(wantsTrainerSignup({ user_metadata: { signupRole: 'trainer' } })).toBe(true);
    expect(wantsTrainerSignup({ user_metadata: { personal: 'ABC123' } })).toBe(false);
    expect(wantsTrainerSignup(null)).toBe(false);
  });

  it('a escolha guardada para o retorno do Google vale por 1 hora e some ao limpar', () => {
    expect(pendingSignupRole()).toBeNull();
    rememberSignupRole('trainer');
    expect(pendingSignupRole()).toBe('trainer');
    clearPendingSignupRole();
    expect(pendingSignupRole()).toBeNull();

    localStorage.setItem('eafit_signup_role', JSON.stringify({ role: 'trainer', at: Date.now() - 2 * 3600 * 1000 }));
    expect(pendingSignupRole()).toBeNull();
    rememberSignupRole('student');
    expect(localStorage.getItem('eafit_signup_role')).toBeNull();
  });
});
