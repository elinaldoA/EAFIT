// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const { api } = vi.hoisted(() => ({
  api: { fetchUsageStatus: vi.fn(), fetchActivityFeed: vi.fn() },
}));

vi.mock('../lib/supabase', () => ({ db: {} }));
vi.mock('../lib/activityUsage', async orig => ({ ...(await orig()), ...api }));

import Activities from './Activities';
import { AdminAccessContext } from '../context/useAdminAccess';

const summary = { total: 10, ativo: 4, parado: 3, nunca: 3, workouts: 12, runs: 2, walks: 1, rides: 3 };
const person = {
  id: 'u1', name: 'Ana', email: 'ana@x.com', status: 'parado', workouts: 0, runs: 0, walks: 0,
  last_activity: '2026-12-01', last_seen: '2026-12-21T01:00:00Z',
};
const run = {
  kind: 'corrida', id: 'a1', user_id: 'u1', name: 'Bia', email: 'bia@x.com',
  day: '2026-12-22', duration_s: 1800, distance_m: 5250, label: 'leve',
};

const wrap = () => render(<MemoryRouter><Activities /></MemoryRouter>);

beforeEach(() => {
  vi.clearAllMocks();
  api.fetchUsageStatus.mockResolvedValue({ rows: [person], total: 1, summary });
  api.fetchActivityFeed.mockResolvedValue({ rows: [run], total: 1 });
});
afterEach(cleanup);

describe('Activities', () => {
  it('mostra os cartões e a situação de cada pessoa', async () => {
    wrap();
    expect((await screen.findByText('Ana')).getAttribute('href')).toBe('/users/u1');
    expect(screen.getByText('Usando', { selector: '.tile__label' }).nextSibling.textContent).toBe('4');
    expect(screen.getByText('Parou', { selector: '.badge' })).toBeTruthy();
    expect(screen.getByText('01/12/2026')).toBeTruthy();
    expect(screen.getByText('20/12/2026')).toBeTruthy(); // 01h UTC ainda é dia 20 no Brasil
  });

  it('o cartão filtra por situação e o período refaz a consulta', async () => {
    wrap();
    await screen.findByText('Ana');
    fireEvent.click(screen.getByText('Pararam', { selector: '.tile__label' }));
    await waitFor(() => expect(api.fetchUsageStatus).toHaveBeenLastCalledWith({ days: 7, status: 'parado', search: '', page: 0 }));
    fireEvent.change(screen.getByLabelText('Período'), { target: { value: '30' } });
    await waitFor(() => expect(api.fetchUsageStatus).toHaveBeenLastCalledWith({ days: 30, status: 'parado', search: '', page: 0 }));
  });

  it('lista as atividades executadas com distância e duração', async () => {
    wrap();
    await screen.findByText('Ana');
    fireEvent.click(screen.getByText('Atividades executadas'));
    expect(await screen.findByText('Bia')).toBeTruthy();
    expect(screen.getByText('Leve · 5,25 km')).toBeTruthy();
    expect(screen.getByText('30 min')).toBeTruthy();
    expect(api.fetchActivityFeed).toHaveBeenLastCalledWith({ days: 7, kind: '', search: '', page: 0 });
  });

  it('mostra os pedais do EAFIT Bike', async () => {
    api.fetchActivityFeed.mockResolvedValue({ rows: [{ ...run, kind: 'pedal', label: 'trilha' }], total: 1 });
    wrap();
    await screen.findByText('Ana');
    expect(screen.getByText(/3 pedal\(is\)/)).toBeTruthy();
    fireEvent.click(screen.getByText('Atividades executadas'));
    expect(await screen.findByText('Trilha · 5,25 km')).toBeTruthy();
    expect(screen.getByText('Pedal', { selector: 'td' })).toBeTruthy();
  });

  it('sem a permissão de Usuários não consulta nem mostra ninguém', () => {
    render(
      <AdminAccessContext.Provider value={{ role: 'leitura', extraAreas: [] }}>
        <Activities />
      </AdminAccessContext.Provider>,
    );
    expect(screen.getByRole('note').textContent).toContain('não tem a área');
    expect(api.fetchUsageStatus).not.toHaveBeenCalled();
  });

  it('mostra o erro e esconde a tabela', async () => {
    api.fetchUsageStatus.mockRejectedValue(new Error('sem conexão'));
    wrap();
    expect((await screen.findByRole('alert')).textContent).toBe('sem conexão');
    expect(screen.queryByRole('table')).toBeNull();
  });
});
