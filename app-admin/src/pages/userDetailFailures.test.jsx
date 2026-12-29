// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, within } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';

const { mockFrom, mockRpc, confirmMock } = vi.hoisted(() => ({ mockFrom: vi.fn(), mockRpc: vi.fn(), confirmMock: vi.fn() }));
vi.mock('../lib/supabase', () => ({ db: { from: mockFrom, rpc: mockRpc, functions: { invoke: vi.fn() } } }));
vi.mock('../context/useAdminAuth', () => ({ useAdminAuth: () => ({ adminUser: { id: 'adm1' } }) }));
vi.mock('../context/confirmContext', () => ({ useConfirm: () => confirmMock, usePrompt: () => vi.fn() }));

import UserDetail from './UserDetail';

function q(result) {
  const obj = new Proxy({}, {
    get(_, prop) {
      if (prop === 'then') return (res, rej) => Promise.resolve(result).then(res, rej);
      return () => obj;
    },
  });
  return obj;
}

let broken = [];
const user = { id: 'u1', email: 'a@x.com', user_metadata: {}, created_at: '2026-01-01' };
beforeEach(() => {
  broken = [];
  mockRpc.mockReset().mockReturnValue(q({ data: [user], error: null }));
  mockFrom.mockReset().mockImplementation(table => q(broken.includes(table)
    ? { data: null, error: { message: 'falhou' } }
    : { data: ['workout_plans', 'trainers', 'account_deactivations'].includes(table) ? null : [], error: null, count: 0 }));
});
afterEach(cleanup);

const open = () => render(
  <MemoryRouter initialEntries={['/users/u1']}>
    <Routes><Route path="/users/:id" element={<UserDetail />} /></Routes>
  </MemoryRouter>,
);

describe('UserDetail com consulta que falha', () => {
  it('avisa o que não carregou e não chama de vazio', async () => {
    broken = ['water_logs', 'push_subscriptions'];
    open();
    expect((await screen.findByRole('alert')).textContent).toMatch(/água, notificações/);
    const water = screen.getByRole('table', { name: 'Água' });
    expect(within(water).getByText('Não foi possível carregar.')).toBeTruthy();
    expect(within(screen.getByRole('table', { name: 'Peso' })).getByText('Sem registros.')).toBeTruthy();
    expect(screen.queryByText(/sem push ativo/)).toBeNull();
  });

  it('plano e séries: o erro aparece na aba de treinos, e tentar de novo recarrega', async () => {
    broken = ['workout_plans', 'exercise_sets'];
    open();
    await screen.findByRole('alert');
    fireEvent.click(screen.getByRole('button', { name: 'Treinos' }));
    expect(screen.queryByText('Sem plano de treino ativo.')).toBeNull();
    expect(screen.queryByText('Sem recordes pessoais registrados.')).toBeNull();
    broken = [];
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByText('Sem plano de treino ativo.')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('tudo certo: sem aviso', async () => {
    open();
    expect(await screen.findByText(/sem push ativo/)).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
