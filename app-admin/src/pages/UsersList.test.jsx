import { describe, it, expect, vi, beforeEach } from 'vitest';

const { mockRpc } = vi.hoisted(() => ({ mockRpc: vi.fn() }));

vi.mock('../lib/supabase', () => ({
  db: { rpc: mockRpc },
}));

import { fetchUsers } from '../lib/users';

beforeEach(() => {
  vi.clearAllMocks();
});

// A função é chamada em páginas (.range): o servidor corta respostas em 1000.
const page = result => ({ range: vi.fn(() => Promise.resolve(result)) });

describe('fetchUsers', () => {
  it('chama admin_list_users e retorna a lista', async () => {
    const rows = [{ id: 'u1', email: 'a@b.com' }];
    mockRpc.mockReturnValue(page({ data: rows, error: null }));

    const result = await fetchUsers();

    expect(mockRpc).toHaveBeenCalledWith('admin_list_users');
    expect(result).toEqual(rows);
  });

  it('junta as páginas quando há mais de 1000 contas', async () => {
    const full = Array.from({ length: 1000 }, (_, i) => ({ id: `u${i}` }));
    const range = vi.fn(from => Promise.resolve({ data: from === 0 ? full : [{ id: 'ultimo' }], error: null }));
    mockRpc.mockReturnValue({ range });

    const result = await fetchUsers();

    expect(result).toHaveLength(1001);
    expect(range).toHaveBeenLastCalledWith(1000, 1999);
  });

  it('retorna array vazio quando data vem null', async () => {
    mockRpc.mockReturnValue(page({ data: null, error: null }));

    const result = await fetchUsers();

    expect(result).toEqual([]);
  });

  it('propaga erro quando a chamada falha (ex.: não-admin)', async () => {
    mockRpc.mockReturnValue(page({ data: null, error: { message: 'not_authorized' } }));

    await expect(fetchUsers()).rejects.toMatchObject({ message: 'not_authorized' });
  });
});
