// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { AdminAccessContext } from '../context/useAdminAccess';

const { wl } = vi.hoisted(() => ({
  wl: {
    fetchWaitlist: vi.fn(), fetchWaitlistSummary: vi.fn(), setNotified: vi.fn(), deleteWaitlistEntry: vi.fn(), exportWaitlistCsv: vi.fn(),
  },
}));

vi.mock('../lib/supabase', () => ({ db: {} }));
vi.mock('../lib/runWaitlist', async orig => ({ ...(await orig()), ...wl }));

import RunWaitlist from './RunWaitlist';

const rows = [
  { id: 'w1', email: 'a@x.com', name: 'Ana', goal: '10k', source: 'site', user_id: 'u1', notified_at: null, created_at: '2026-10-01T12:00:00Z' },
  { id: 'w2', email: 'b@x.com', name: null, goal: null, source: 'instagram', user_id: null, notified_at: '2026-10-02T12:00:00Z', created_at: '2026-10-01T12:00:00Z' },
];
const summary = { total: 2, withAccount: 1, pending: 1, bySource: [['site', 1], ['instagram', 1]] };

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  wl.fetchWaitlist.mockResolvedValue({ rows, total: 2 });
  wl.fetchWaitlistSummary.mockResolvedValue(summary);
  wl.setNotified.mockResolvedValue();
  wl.deleteWaitlistEntry.mockResolvedValue();
});

describe('RunWaitlist', () => {
  it('mostra carregamento, resumo e as pessoas', async () => {
    render(<RunWaitlist />);
    expect(screen.getByRole('status')).toBeTruthy();
    expect(await screen.findByText(/Ana · a@x.com/)).toBeTruthy();
    expect(screen.getByText('Pré-cadastro do Run')).toBeTruthy();
    expect(screen.getByText('Tem conta')).toBeTruthy();
    expect(screen.getByText('Avisado')).toBeTruthy();
    expect(screen.getByText('instagram · 1')).toBeTruthy();
    expect(screen.getByText('a avisar').closest('span').textContent).toBe('1 a avisar');
  });

  it('usa a tabela do Walk quando pedido', async () => {
    render(<RunWaitlist table="walk_waitlist" />);
    expect(await screen.findByText('Pré-cadastro do Walk')).toBeTruthy();
    await waitFor(() => expect(wl.fetchWaitlist).toHaveBeenCalledWith(expect.objectContaining({ table: 'walk_waitlist' })));
    expect(wl.fetchWaitlistSummary).toHaveBeenCalledWith('walk_waitlist');
  });

  it('estado vazio', async () => {
    wl.fetchWaitlist.mockResolvedValue({ rows: [], total: 0 });
    wl.fetchWaitlistSummary.mockResolvedValue({ total: 0, withAccount: 0, pending: 0, bySource: [] });
    render(<RunWaitlist />);
    expect(await screen.findByText('Ninguém na lista com esse filtro.')).toBeTruthy();
    expect(screen.queryByText('Todas as origens')).toBeNull();
  });

  it('erro de carregamento mostra alerta e esconde a lista', async () => {
    wl.fetchWaitlist.mockRejectedValue(new Error('Failed to fetch'));
    render(<RunWaitlist />);
    expect((await screen.findByRole('alert')).textContent).toBe('Failed to fetch');
    expect(screen.queryByText('Ninguém na lista com esse filtro.')).toBeNull();
  });

  it('filtra por aviso e por origem, voltando à página 1', async () => {
    render(<RunWaitlist />);
    await screen.findByText(/Ana · a@x.com/);
    fireEvent.click(screen.getByText('A avisar'));
    await waitFor(() => expect(wl.fetchWaitlist).toHaveBeenLastCalledWith(expect.objectContaining({ notified: 'pendente', page: 0 })));
    fireEvent.click(await screen.findByText('instagram · 1'));
    await waitFor(() => expect(wl.fetchWaitlist).toHaveBeenLastCalledWith(expect.objectContaining({ source: 'instagram', notified: 'pendente' })));
  });

  it('resposta atrasada de um filtro antigo não sobrescreve a do filtro atual', async () => {
    render(<RunWaitlist />);
    await screen.findByText(/Ana · a@x.com/);
    let releaseSlow;
    wl.fetchWaitlist
      .mockImplementationOnce(() => new Promise(r => { releaseSlow = r; }))
      .mockResolvedValueOnce({ rows: [{ ...rows[1], id: 'w9', email: 'nova@x.com', name: 'Nova' }], total: 1 });
    fireEvent.click(screen.getByText('A avisar'));
    await waitFor(() => expect(wl.fetchWaitlist).toHaveBeenCalledTimes(2));
    fireEvent.click(screen.getByText('Avisados'));
    expect(await screen.findByText(/Nova · nova@x.com/)).toBeTruthy();
    await act(async () => { releaseSlow({ rows: [{ ...rows[0], name: 'Velha', email: 'velha@x.com' }], total: 1 }); });
    expect(screen.queryByText(/velha@x.com/)).toBeNull();
    expect(screen.getByText(/Nova · nova@x.com/)).toBeTruthy();
  });

  it('marca como avisado e volta para a avisar', async () => {
    render(<RunWaitlist />);
    await screen.findByText(/Ana · a@x.com/);
    fireEvent.click(screen.getByText('Marcar como avisado'));
    await waitFor(() => expect(wl.setNotified).toHaveBeenCalledWith('w1', true, 'run_waitlist'));
    fireEvent.click(screen.getByText('Voltar para a avisar'));
    await waitFor(() => expect(wl.setNotified).toHaveBeenCalledWith('w2', false, 'run_waitlist'));
  });

  it('remove só depois de confirmar', async () => {
    render(<RunWaitlist />);
    await screen.findByText(/Ana · a@x.com/);
    window.confirm.mockReturnValueOnce(false);
    fireEvent.click(screen.getAllByText('Remover')[0]);
    await new Promise(r => setTimeout(r, 20));
    expect(wl.deleteWaitlistEntry).not.toHaveBeenCalled();
    fireEvent.click(screen.getAllByText('Remover')[0]);
    await waitFor(() => expect(wl.deleteWaitlistEntry).toHaveBeenCalledWith('w1', 'run_waitlist'));
  });

  it('falha ao remover mostra o erro', async () => {
    wl.deleteWaitlistEntry.mockRejectedValue(new Error('sem permissão'));
    render(<RunWaitlist />);
    await screen.findByText(/Ana · a@x.com/);
    fireEvent.click(screen.getAllByText('Remover')[0]);
    expect((await screen.findByRole('alert')).textContent).toBe('sem permissão');
  });

  it('sem a área "users" os botões ficam desabilitados', async () => {
    render(
      <AdminAccessContext.Provider value={{ role: 'analyst', extraAreas: [], hiddenScreens: [], loaded: true }}>
        <RunWaitlist />
      </AdminAccessContext.Provider>,
    );
    await screen.findByText(/Ana · a@x.com/);
    expect(screen.getAllByText('Remover')[0].closest('fieldset').disabled).toBe(true);
  });

  it('pagina quando passa de 50', async () => {
    wl.fetchWaitlist.mockResolvedValue({ rows, total: 120 });
    render(<RunWaitlist />);
    await screen.findByText(/Ana · a@x.com/);
    expect(screen.getByText('120 pessoa(s) · página 1 de 3')).toBeTruthy();
    fireEvent.click(screen.getByText('Próxima'));
    await waitFor(() => expect(wl.fetchWaitlist).toHaveBeenLastCalledWith(expect.objectContaining({ page: 1 })));
  });

  it('exporta o CSV por link temporário', async () => {
    wl.exportWaitlistCsv.mockResolvedValue('email\na@x.com');
    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    render(<RunWaitlist />);
    await screen.findByText(/Ana · a@x.com/);
    fireEvent.click(screen.getByText('Exportar CSV'));
    await waitFor(() => expect(click).toHaveBeenCalled());
    expect(wl.exportWaitlistCsv).toHaveBeenCalledWith('run_waitlist');
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:x');
  });

  it('falha na exportação mostra erro', async () => {
    wl.exportWaitlistCsv.mockRejectedValue(new Error('export quebrou'));
    render(<RunWaitlist />);
    await screen.findByText(/Ana · a@x.com/);
    fireEvent.click(screen.getByText('Exportar CSV'));
    expect((await screen.findByRole('alert')).textContent).toBe('export quebrou');
  });
});
