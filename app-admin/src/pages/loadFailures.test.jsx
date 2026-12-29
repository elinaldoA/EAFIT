// @vitest-environment jsdom
// Consulta que falha não pode aparecer como "não há nada" nem como valor padrão.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const { mockRpc, mockFrom, mkt } = vi.hoisted(() => ({
  mockRpc: vi.fn(), mockFrom: vi.fn(), mkt: { fetchAccounts: vi.fn(), fetchComments: vi.fn() },
}));
vi.mock('../lib/supabase', () => ({ db: { rpc: mockRpc, from: mockFrom } }));
vi.mock('../context/confirmContext', () => ({ useConfirm: () => vi.fn() }));
vi.mock('../lib/marketing', async orig => ({ ...(await orig()), ...mkt }));
vi.mock('../components/MarketingAutoReply', () => ({ default: () => null }));

import MarketingAccounts from './MarketingAccounts';
import MarketingComments from './MarketingComments';
import MinVersionCard from '../components/MinVersionCard';
import { fetchCosts } from '../lib/costs';
import { fetchLeague } from '../lib/leagues';
import { fetchDeactivatedIds } from '../lib/users';
import { clearSoftFailures, useSoftFailures } from '../lib/softFail';

const failed = { data: null, error: new Error('sem permissão') };
// Consulta encadeável que sempre termina em erro.
const failingQuery = () => {
  const q = { then: (ok, no) => Promise.resolve(failed).then(ok, no) };
  for (const m of ['select', 'eq', 'order', 'limit', 'range', 'maybeSingle']) q[m] = () => q;
  return q;
};

beforeEach(() => {
  vi.clearAllMocks();
  mockFrom.mockImplementation(failingQuery);
  mockRpc.mockResolvedValue({ data: [], error: null });
});
afterEach(() => { cleanup(); clearSoftFailures(); });

describe('telas com consulta que falhou', () => {
  it('contas conectadas: mostra o erro, não "nenhuma rede"', async () => {
    mkt.fetchAccounts.mockRejectedValue(new Error('sem permissão'));
    render(<MemoryRouter><MarketingAccounts /></MemoryRouter>);
    expect(await screen.findByText('Erro: sem permissão')).toBeTruthy();
    expect(screen.queryByText('Nenhuma rede conectada ainda.')).toBeNull();
  });

  it('comentários: mostra o erro, não "tudo respondido"', async () => {
    mkt.fetchComments.mockRejectedValue(new Error('sem permissão'));
    render(<MemoryRouter><MarketingComments /></MemoryRouter>);
    expect(await screen.findByText('Erro: sem permissão')).toBeTruthy();
    expect(screen.queryByText('Tudo respondido por aqui.')).toBeNull();
  });

  it('versão mínima: avisa que não carregou', async () => {
    mockRpc.mockResolvedValue(failed);
    render(<MinVersionCard saved={{ version: '', mode: 'warn', message: '' }} adminId="adm1" onSaved={() => {}} />);
    expect(await screen.findByText('Não foi possível carregar as versões em uso.')).toBeTruthy();
    expect(screen.queryByText(/Nenhum acesso com versão/)).toBeNull();
  });

  it('custos e ligas: erro em vez do plano padrão ou de "liga desligada"', async () => {
    await expect(fetchCosts()).rejects.toThrow('sem permissão');
    await expect(fetchLeague('2026-12-01')).rejects.toThrow('sem permissão');
  });

  it('contas desativadas: a lista segue, mas o aviso aparece', async () => {
    function Labels() { return <p>{useSoftFailures().map(f => f.label).join()}</p>; }
    render(<Labels />);
    expect((await fetchDeactivatedIds()).size).toBe(0);
    expect(await screen.findByText('Usuários: contas desativadas')).toBeTruthy();
  });
});
