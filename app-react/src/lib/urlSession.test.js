// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { holdForeignSession, takeHeldSession } from './urlSession';

const KEY = 'sb-teste-auth-token';
const jwt = sub => `x.${btoa(JSON.stringify({ sub }))}.y`;

beforeEach(() => {
  localStorage.clear();
  takeHeldSession();
  window.history.replaceState(null, '', '/app/');
});

const open = sub => window.history.replaceState(null, '', `/app/#access_token=${jwt(sub)}&refresh_token=r&type=recovery`);
const signedIn = id => localStorage.setItem(KEY, JSON.stringify({ user: { id, email: `${id}@x.com` } }));

describe('holdForeignSession', () => {
  it('retém a sessão de outra conta e limpa o endereço', () => {
    signedIn('u1');
    open('u2');
    holdForeignSession(KEY);
    expect(window.location.hash).toBe('');
    expect(takeHeldSession()).toMatchObject({ refresh_token: 'r', type: 'recovery' });
    expect(takeHeldSession()).toBeNull();
  });

  it('sem sessão aberta (login Google, confirmação) deixa o supabase-js seguir', () => {
    open('u2');
    holdForeignSession(KEY);
    expect(window.location.hash).toContain('access_token');
    expect(takeHeldSession()).toBeNull();
  });

  it('mesma conta segue direto', () => {
    signedIn('u1');
    open('u1');
    holdForeignSession(KEY);
    expect(window.location.hash).toContain('access_token');
  });

  it('também retém quando os códigos vêm na query', () => {
    signedIn('u1');
    window.history.replaceState(null, '', `/app/?access_token=${jwt('u2')}&refresh_token=r`);
    holdForeignSession(KEY);
    expect(window.location.search).toBe('');
    expect(takeHeldSession()).not.toBeNull();
  });
});
