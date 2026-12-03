import { describe, it, expect, vi } from 'vitest';

const { invoke } = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock('./supabase', () => ({ db: { functions: { invoke } } }));

import { invokeFunction } from './invokeFunction';

describe('invokeFunction', () => {
  it('troca o erro genérico pelo motivo que a função devolveu', async () => {
    invoke.mockResolvedValue({ data: null, error: { message: 'non-2xx', context: { json: async () => ({ error: 'Seu perfil não tem a área Usuários.' }) } } });
    const { error } = await invokeFunction('admin-users', { body: {} });
    expect(error.message).toBe('Seu perfil não tem a área Usuários.');
  });

  it('sem JSON no corpo, mantém o erro original', async () => {
    const original = { message: 'rede', context: { json: async () => { throw new Error('html'); } } };
    invoke.mockResolvedValue({ data: null, error: original });
    expect((await invokeFunction('admin-users', {})).error).toBe(original);
  });

  it('sucesso passa direto', async () => {
    invoke.mockResolvedValue({ data: { ok: true }, error: null });
    expect(await invokeFunction('admin-users', {})).toEqual({ data: { ok: true }, error: null });
  });
});
