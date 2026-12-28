// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const { mu, csv } = vi.hoisted(() => ({
  mu: { fetchUsageSummary: vi.fn(), fetchModuleUsers: vi.fn(), fetchAllModuleUsers: vi.fn() },
  csv: { downloadCsv: vi.fn() },
}));

vi.mock('../lib/supabase', () => ({ db: {} }));
vi.mock('../lib/moduleUsage', async orig => ({ ...(await orig()), ...mu }));
vi.mock('../lib/csv', async orig => ({ ...(await orig()), ...csv }));

import ModuleUsage from './ModuleUsage';

const summary = { total: 10, onlyStrength: 4, onlyRun: 2, onlyWalk: 1, both: 1, none: 2, beta: 3, betaWalk: 1, waitlist: 5, onlyBike: 0, betaBike: 0 };
const row = {
  mu_id: 'u1', mu_name: 'Ana', mu_email: 'ana@x.com', mu_declared: 'corrida', mu_usage: 'ambos',
  mu_train_30d: 6, mu_last_train: '2026-10-05', mu_runs_30d: 3, mu_last_run: '2026-10-07',
  mu_walks_30d: null, mu_last_walk: null, mu_beta: true, mu_waitlist: false, mu_beta_walk: false,
  mu_rides_30d: 2, mu_last_ride: '2026-10-06', mu_beta_bike: false,
};

const wrap = () => render(<MemoryRouter><ModuleUsage /></MemoryRouter>);

beforeEach(() => {
  vi.clearAllMocks();
  mu.fetchUsageSummary.mockResolvedValue(summary);
  mu.fetchModuleUsers.mockResolvedValue({ rows: [row], total: 1 });
});
afterEach(() => vi.useRealTimers());

describe('ModuleUsage', () => {
  it('mostra carregamento e depois a tabela, os cartões e a composição da base', async () => {
    wrap();
    expect(screen.getByRole('status')).toBeTruthy();
    expect(await screen.findByText('Ana')).toBeTruthy();
    expect(screen.getByText('Ana').getAttribute('href')).toBe('/users/u1');
    expect(screen.getByText('Usa mais de um')).toBeTruthy();
    expect(screen.getByText('última: 07/10/2026')).toBeTruthy();
    expect(screen.getByText('última: —')).toBeTruthy();
    expect(screen.getByRole('img', { name: /Composição da base/ })).toBeTruthy();
    expect(screen.getByText('Contas (sem admins)').nextSibling.textContent).toBe('10');
    expect(screen.getByText('40% da base')).toBeTruthy();
  });

  it('mostra estado vazio quando ninguém tem o filtro', async () => {
    mu.fetchModuleUsers.mockResolvedValue({ rows: [], total: 0 });
    wrap();
    expect(await screen.findByText('Ninguém com esse filtro.')).toBeTruthy();
    expect(screen.queryByText(/página 1 de/)).toBeNull();
  });

  it('base vazia: sem barra de composição e sem divisão por zero', async () => {
    mu.fetchUsageSummary.mockResolvedValue({ ...summary, total: 0, onlyStrength: 0, onlyRun: 0, onlyWalk: 0, onlyBike: 0, both: 0, none: 0 });
    mu.fetchModuleUsers.mockResolvedValue({ rows: [], total: 0 });
    wrap();
    await screen.findByText('Ninguém com esse filtro.');
    expect(screen.queryByRole('img', { name: /Composição/ })).toBeNull();
    expect(screen.queryByText('NaN%')).toBeNull();
  });

  it('mostra o erro e esconde a tabela', async () => {
    mu.fetchModuleUsers.mockRejectedValue(new Error('sem conexão'));
    wrap();
    expect((await screen.findByRole('alert')).textContent).toBe('sem conexão');
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.queryByText('Ninguém com esse filtro.')).toBeNull();
  });

  it('clicar em um cartão filtra pelo módulo e volta à página 1; o chip limpa', async () => {
    wrap();
    await screen.findByText('Ana');
    fireEvent.click(screen.getByText('Só Run', { selector: '.tile__label' }));
    await waitFor(() => expect(mu.fetchModuleUsers).toHaveBeenLastCalledWith({ filter: 'corrida', search: '', page: 0 }));
    const chip = await screen.findByText('Só Run ✕');
    fireEvent.click(chip);
    await waitFor(() => expect(mu.fetchModuleUsers).toHaveBeenLastCalledWith({ filter: '', search: '', page: 0 }));
    expect(screen.queryByText('Só Run ✕')).toBeNull();
  });

  it('resposta atrasada de um filtro antigo não sobrescreve a do filtro atual', async () => {
    wrap();
    await screen.findByText('Ana');
    let releaseSlow;
    mu.fetchModuleUsers
      .mockImplementationOnce(() => new Promise(r => { releaseSlow = r; }))
      .mockResolvedValueOnce({ rows: [{ ...row, mu_id: 'u2', mu_name: 'Bia', mu_email: 'bia@x.com' }], total: 1 });
    fireEvent.click(screen.getByText('Só Run', { selector: '.tile__label' }));
    await waitFor(() => expect(mu.fetchModuleUsers).toHaveBeenCalledTimes(2));
    fireEvent.click(screen.getByText('Só Walk', { selector: '.tile__label' }));
    expect(await screen.findByText('Bia')).toBeTruthy();
    await act(async () => { releaseSlow({ rows: [{ ...row, mu_id: 'u3', mu_name: 'Velha', mu_email: 'velha@x.com' }], total: 1 }); });
    expect(screen.queryByText('Velha')).toBeNull();
    expect(screen.getByText('Bia')).toBeTruthy();
  });

  it('a busca espera 300 ms antes de consultar', async () => {
    wrap();
    await screen.findByText('Ana');
    vi.useFakeTimers();
    fireEvent.change(screen.getByLabelText('Buscar por nome ou e-mail'), { target: { value: 'ana' } });
    expect(mu.fetchModuleUsers).toHaveBeenCalledTimes(1);
    await act(async () => { vi.advanceTimersByTime(350); });
    vi.useRealTimers();
    await waitFor(() => expect(mu.fetchModuleUsers).toHaveBeenLastCalledWith({ filter: '', search: 'ana', page: 0 }));
  });

  it('pagina quando há mais de uma página', async () => {
    mu.fetchModuleUsers.mockResolvedValue({ rows: [row], total: 120 });
    wrap();
    await screen.findByText('Ana');
    expect(screen.getByText(/1–50 de 120 · página 1 de 3/)).toBeTruthy();
    expect(screen.getByText('Anterior').disabled).toBe(true);
    fireEvent.click(screen.getByText('Próxima'));
    await waitFor(() => expect(mu.fetchModuleUsers).toHaveBeenLastCalledWith({ filter: '', search: '', page: 1 }));
    fireEvent.click(await screen.findByText('Última »'));
    await waitFor(() => expect(mu.fetchModuleUsers).toHaveBeenLastCalledWith({ filter: '', search: '', page: 2 }));
    expect((await screen.findByText('Próxima')).disabled).toBe(true);
  });

  it('exporta o CSV com BOM e o filtro atual', async () => {
    mu.fetchAllModuleUsers.mockResolvedValue([row]);
    wrap();
    await screen.findByText('Ana');
    fireEvent.click(screen.getByText('Exportar CSV'));
    await waitFor(() => expect(csv.downloadCsv).toHaveBeenCalled());
    expect(mu.fetchAllModuleUsers).toHaveBeenCalledWith({ filter: '', search: '' });
    const [name, content] = csv.downloadCsv.mock.calls[0];
    expect(name).toBe('uso-por-modulo.csv');
    expect(content.startsWith('\uFEFFEmail,Nome')).toBe(true);
    expect(content).toContain('ana@x.com');
  });

  it('falha na exportação aparece como alerta', async () => {
    mu.fetchAllModuleUsers.mockRejectedValue(new Error('falhou export'));
    wrap();
    await screen.findByText('Ana');
    fireEvent.click(screen.getByText('Exportar CSV'));
    expect((await screen.findByRole('alert')).textContent).toBe('falhou export');
  });
});
