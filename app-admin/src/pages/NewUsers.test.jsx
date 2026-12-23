// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const { users, usage } = vi.hoisted(() => ({
  users: { fetchUsersPage: vi.fn() },
  usage: { fetchUsageStatus: vi.fn() },
}));

vi.mock('../lib/supabase', () => ({ db: {} }));
vi.mock('../lib/users', () => users);
vi.mock('../lib/activityUsage', async orig => ({ ...(await orig()), ...usage }));

import NewUsers from './NewUsers';
import { fetchNewUsers, startDay } from '../lib/newUsers';
import { AdminAccessContext } from '../context/useAdminAccess';

const account = (id, created_at, extra = {}) => ({
  id, email: `${id}@x.com`, nome: id, created_at, email_confirmed_at: created_at, is_admin: false, ...extra,
});
const now = new Date('2026-12-23T15:00:00Z');
const rows = [
  account('ana', '2026-12-23T12:00:00Z'),
  account('bia', '2026-12-17T03:00:00Z', { email_confirmed_at: null }), // 00h do dia 17 no Brasil
  account('chefe', '2026-12-20T12:00:00Z', { is_admin: true }),
  account('antigo', '2026-12-17T02:00:00Z'), // 23h do dia 16: período anterior
];

beforeEach(() => {
  vi.clearAllMocks();
  users.fetchUsersPage.mockResolvedValue({ rows, total: rows.length });
  usage.fetchUsageStatus.mockResolvedValue({ rows: [{ id: 'bia' }], total: 1 });
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe('fetchNewUsers', () => {
  it('separa o período pelo dia do Brasil, sem admins', async () => {
    expect(startDay('2026-12-23', 7)).toBe('2026-12-17');
    const res = await fetchNewUsers(7, now);
    expect(res.rows.map(r => [r.id, r.started, r.confirmed])).toEqual([['ana', true, true], ['bia', false, false]]);
    expect(res.previous).toBe(1);
  });
});

describe('NewUsers', () => {
  it('mostra os cartões e filtra quem ainda não registrou nada', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(now);
    render(<MemoryRouter><NewUsers /></MemoryRouter>);
    expect((await screen.findByText('ana')).getAttribute('href')).toBe('/users/ana');
    expect(screen.getByText('Novos cadastros').nextSibling.textContent).toBe('2');
    fireEvent.click(screen.getByText('Ainda sem registro', { selector: '.tile__label' }));
    expect(screen.queryByText('ana')).toBeNull();
    expect(screen.getByText('bia')).toBeTruthy();
  });

  it('sem a permissão de Usuários não consulta ninguém', () => {
    render(
      <AdminAccessContext.Provider value={{ role: 'leitura', extraAreas: [] }}>
        <NewUsers />
      </AdminAccessContext.Provider>,
    );
    expect(screen.getByRole('note').textContent).toContain('não tem a área');
    expect(users.fetchUsersPage).not.toHaveBeenCalled();
  });

  it('mostra o erro da consulta', async () => {
    users.fetchUsersPage.mockRejectedValue(new Error('sem conexão'));
    render(<MemoryRouter><NewUsers /></MemoryRouter>);
    expect((await screen.findByRole('alert')).textContent).toBe('sem conexão');
    expect(screen.queryByRole('table')).toBeNull();
  });
});
