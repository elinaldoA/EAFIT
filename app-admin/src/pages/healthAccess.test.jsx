// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AdminAccessContext } from '../context/useAdminAccess';
import Safety from './Safety';

const { mockRpc } = vi.hoisted(() => ({ mockRpc: vi.fn() }));
vi.mock('../lib/supabase', () => ({ db: { rpc: mockRpc } }));

const show = role => render(
  <AdminAccessContext.Provider value={{ role, extraAreas: [], hiddenScreens: [], loaded: true }}>
    <MemoryRouter><Safety /></MemoryRouter>
  </AdminAccessContext.Provider>,
);

describe('dados de saúde no painel', () => {
  beforeEach(() => { mockRpc.mockReset().mockResolvedValue({ data: [], error: null }); });

  it.each(['leitura', 'conteudo'])('admin "%s" vê o aviso e nem consulta os relatos', role => {
    show(role);
    expect(screen.getByRole('note').textContent).toMatch(/Dados de saúde ocultos/);
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it('suporte continua vendo', async () => {
    show('suporte');
    expect(await screen.findByText(/Nenhum relato de dor forte/)).toBeTruthy();
    expect(screen.queryByRole('note')).toBeNull();
  });
});
