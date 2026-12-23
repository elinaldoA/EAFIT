// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';

const { ev } = vi.hoisted(() => ({
  ev: { fetchRunEventsAdmin: vi.fn(), saveRunEvent: vi.fn(), setEventsStatus: vi.fn(), deleteRunEvent: vi.fn() },
}));

vi.mock('../lib/supabase', () => ({ db: {} }));
vi.mock('../lib/runEvents', async orig => ({ ...(await orig()), ...ev }));

import RunEvents from './RunEvents';

const mk = (i, over = {}) => ({
  id: `e${i}`, name: `Prova ${i}`, event_date: '2026-11-15', city: 'Vitória', state: 'ES', venue: null,
  distances: [5, 10.5], lat: -20.3, lng: -40.3, url: null, source: 'import', source_url: null, status: 'draft', ...over,
});
const rows = [
  mk(1),
  mk(2, { status: 'approved', city: 'Serra', url: 'https://org.com' }),
  mk(3, { status: 'rejected', lat: null, lng: null, venue: 'Praça' }),
];

beforeEach(() => {
  vi.clearAllMocks();
  window.scrollTo = vi.fn();
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  ev.fetchRunEventsAdmin.mockResolvedValue(rows);
  ev.saveRunEvent.mockResolvedValue();
  ev.setEventsStatus.mockResolvedValue();
  ev.deleteRunEvent.mockResolvedValue();
});

describe('RunEvents', () => {
  it('carrega e mostra só rascunhos por padrão, com contagem por situação', async () => {
    render(<RunEvents />);
    expect(screen.getByRole('status')).toBeTruthy();
    expect(await screen.findByText('Prova 1')).toBeTruthy();
    expect(screen.queryByText('Prova 2')).toBeNull();
    expect(screen.getByText(/1 rascunho\(s\), 1 aprovada\(s\), 1 descartada\(s\)/)).toBeTruthy();
    expect(screen.getByText('5; 10,5')).toBeTruthy();
    expect(screen.getByText('15/11/2026')).toBeTruthy();
    expect(screen.getByText('1 prova(s) no filtro.')).toBeTruthy();
  });

  it('estado vazio sem provas', async () => {
    ev.fetchRunEventsAdmin.mockResolvedValue([]);
    render(<RunEvents />);
    expect(await screen.findByText(/Nenhuma prova cadastrada ainda/)).toBeTruthy();
    expect(screen.getByLabelText('Situação').value).toBe('');
    expect(screen.queryByText(/Aprovar as/)).toBeNull();
    expect(screen.queryByText('Ver todas as provas')).toBeNull();
  });

  it('sem rascunhos na primeira carga, abre em "Todas" em vez de lista vazia', async () => {
    ev.fetchRunEventsAdmin.mockResolvedValue([rows[1], rows[2]]);
    render(<RunEvents />);
    expect(await screen.findByText('Prova 2')).toBeTruthy();
    expect(screen.getByText('Prova 3')).toBeTruthy();
    expect(screen.getByLabelText('Situação').value).toBe('');
    expect(screen.queryByText('Nenhuma prova com esses filtros.')).toBeNull();
  });

  it('rascunhos acabam depois de aprovar: mensagem clara e atalho "Ver todas as provas"', async () => {
    ev.fetchRunEventsAdmin
      .mockResolvedValueOnce([mk(1), rows[1]])
      .mockResolvedValue([mk(1, { status: 'approved' }), rows[1]]);
    render(<RunEvents />);
    await screen.findByText('Prova 1');
    expect(screen.getByLabelText('Situação').value).toBe('draft');
    fireEvent.click(screen.getByText('Aprovar'));
    expect(await screen.findByText(/Nenhum rascunho para revisar/)).toBeTruthy();
    fireEvent.click(screen.getByText('Ver todas as provas'));
    expect(screen.getByText('Prova 1')).toBeTruthy();
    expect(screen.getByText('Prova 2')).toBeTruthy();
    expect(screen.getByLabelText('Situação').value).toBe('');
  });

  it('busca sem resultado oferece limpar filtros', async () => {
    render(<RunEvents />);
    await screen.findByText('Prova 1');
    fireEvent.change(screen.getByLabelText('Buscar por nome ou cidade…'), { target: { value: 'zzz' } });
    expect(screen.getByText('Nenhuma prova com esses filtros.')).toBeTruthy();
    fireEvent.click(screen.getByText('Ver todas as provas'));
    expect(screen.getByText('Prova 2')).toBeTruthy();
    expect(screen.getByLabelText('Buscar por nome ou cidade…').value).toBe('');
  });

  it('erro de carregamento (offline) mostra alerta', async () => {
    ev.fetchRunEventsAdmin.mockRejectedValue(new Error('Failed to fetch'));
    render(<RunEvents />);
    expect((await screen.findByRole('alert')).textContent).toBe('Failed to fetch');
    expect(screen.queryByText('Nova prova')).toBeNull();
  });

  it('falha no recarregamento mantém a lista e avisa, com "Tentar de novo"', async () => {
    ev.fetchRunEventsAdmin.mockResolvedValueOnce(rows).mockRejectedValueOnce(new Error('Failed to fetch'));
    render(<RunEvents />);
    await screen.findByText('Prova 1');
    fireEvent.click(screen.getByText('Aprovar'));
    const alert = await screen.findByText(/Não deu para atualizar a lista/);
    expect(alert.textContent).toContain('Motivo: Failed to fetch');
    expect(screen.getByText('Prova 1')).toBeTruthy();
    expect(screen.getByText('Nova prova', { selector: 'button' })).toBeTruthy();
    expect(screen.getByText('1 prova(s) aprovada(s).')).toBeTruthy();
    fireEvent.click(screen.getByText('Tentar de novo'));
    await waitFor(() => expect(screen.queryByText(/Não deu para atualizar a lista/)).toBeNull());
    expect(ev.fetchRunEventsAdmin).toHaveBeenCalledTimes(3);
  });

  it('filtro por situação "Todas" e busca por cidade', async () => {
    render(<RunEvents />);
    await screen.findByText('Prova 1');
    fireEvent.change(screen.getByLabelText('Situação'), { target: { value: '' } });
    expect(screen.getByText('Prova 2')).toBeTruthy();
    expect(screen.getByText('Prova 3')).toBeTruthy();
    expect(screen.getByText('sem coordenadas')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Buscar por nome ou cidade…'), { target: { value: 'serra' } });
    expect(screen.getByText('Prova 2')).toBeTruthy();
    expect(screen.queryByText('Prova 1')).toBeNull();
    fireEvent.change(screen.getByLabelText('Buscar por nome ou cidade…'), { target: { value: 'zzz' } });
    expect(screen.getByText('Nenhuma prova com esses filtros.')).toBeTruthy();
  });

  it('aprovar uma prova', async () => {
    render(<RunEvents />);
    await screen.findByText('Prova 1');
    fireEvent.click(screen.getByText('Aprovar'));
    await waitFor(() => expect(ev.setEventsStatus).toHaveBeenCalledWith(['e1'], 'approved'));
    expect(await screen.findByText('1 prova(s) aprovada(s).')).toBeTruthy();
    expect(ev.fetchRunEventsAdmin).toHaveBeenCalledTimes(2);
  });

  it('descartar uma prova', async () => {
    render(<RunEvents />);
    await screen.findByText('Prova 1');
    fireEvent.click(screen.getByText('Descartar'));
    await waitFor(() => expect(ev.setEventsStatus).toHaveBeenCalledWith(['e1'], 'rejected'));
    expect(await screen.findByText('1 prova(s) descartada(s).')).toBeTruthy();
  });

  it('falha ao aprovar mostra erro', async () => {
    ev.setEventsStatus.mockRejectedValue({ code: '42501', message: 'row-level security' });
    render(<RunEvents />);
    await screen.findByText('Prova 1');
    fireEvent.click(screen.getByText('Aprovar'));
    expect((await screen.findByRole('alert')).textContent).toBe('Erro: Seu papel não permite alterar as provas.');
  });

  it('aprovar todas do filtro confirma antes; cancelar não muda nada', async () => {
    ev.fetchRunEventsAdmin.mockResolvedValue([mk(1), mk(4)]);
    render(<RunEvents />);
    await screen.findByText('Prova 1');
    window.confirm.mockReturnValueOnce(false);
    fireEvent.click(screen.getByText('Aprovar as 2 do filtro'));
    await new Promise(r => setTimeout(r, 20));
    expect(ev.setEventsStatus).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('Aprovar as 2 do filtro'));
    await waitFor(() => expect(ev.setEventsStatus).toHaveBeenCalledWith(['e1', 'e4'], 'approved'));
  });

  it('o botão de aprovar em massa some fora do filtro de rascunhos', async () => {
    render(<RunEvents />);
    await screen.findByText('Prova 1');
    fireEvent.change(screen.getByLabelText('Situação'), { target: { value: 'approved' } });
    expect(screen.queryByText(/Aprovar as/)).toBeNull();
  });

  it('excluir confirma e remove', async () => {
    render(<RunEvents />);
    await screen.findByText('Prova 1');
    fireEvent.click(screen.getByText('Excluir'));
    await waitFor(() => expect(ev.deleteRunEvent).toHaveBeenCalledWith('e1'));
    expect(await screen.findByText('"Prova 1" excluída.')).toBeTruthy();
  });

  it('nova prova: valida antes de salvar', async () => {
    render(<RunEvents />);
    await screen.findByText('Prova 1');
    fireEvent.click(screen.getByText('Nova prova', { selector: 'button' }));
    fireEvent.click(screen.getByText('Criar prova'));
    expect(await screen.findByText('Nome de 3 a 120 caracteres.')).toBeTruthy();
    expect(screen.getByText('Informe a data.')).toBeTruthy();
    expect(screen.getByText('UF com 2 letras.')).toBeTruthy();
    expect(ev.saveRunEvent).not.toHaveBeenCalled();
  });

  it('nova prova: salva com UF maiúscula e distâncias convertidas', async () => {
    render(<RunEvents />);
    await screen.findByText('Prova 1');
    fireEvent.click(screen.getByText('Nova prova', { selector: 'button' }));
    const form = screen.getByText('Nova prova', { selector: 'h2' }).closest('form');
    const t = within(form).getAllByRole('textbox');
    // ordem: nome, distâncias, cidade, UF, local, lat, lng
    fireEvent.change(t[0], { target: { value: 'Corrida da Praia' } });
    fireEvent.change(t[1], { target: { value: '5; 21,1' } });
    fireEvent.change(t[3], { target: { value: 'es' } });
    fireEvent.change(form.querySelector('input[type="date"]'), { target: { value: '2026-12-20' } });
    fireEvent.click(screen.getByText('Criar prova'));
    await waitFor(() => expect(ev.saveRunEvent).toHaveBeenCalled());
    const [id, value] = ev.saveRunEvent.mock.calls[0];
    expect(id).toBeUndefined();
    expect(value).toMatchObject({ name: 'Corrida da Praia', state: 'ES', distances: [5, 21.1], event_date: '2026-12-20', lat: null, url: null });
    expect(await screen.findByText('Salvo.')).toBeTruthy();
    expect(screen.queryByText('Nova prova', { selector: 'h2' })).toBeNull();
  });

  it('nova prova: latitude sem longitude é recusada', async () => {
    render(<RunEvents />);
    await screen.findByText('Prova 1');
    fireEvent.click(screen.getByText('Nova prova', { selector: 'button' }));
    const form = screen.getByText('Nova prova', { selector: 'h2' }).closest('form');
    const t = within(form).getAllByRole('textbox');
    fireEvent.change(t[0], { target: { value: 'Corrida X' } });
    fireEvent.change(t[3], { target: { value: 'ES' } });
    fireEvent.change(t[5], { target: { value: '-20,3' } });
    fireEvent.change(form.querySelector('input[type="date"]'), { target: { value: '2026-12-20' } });
    fireEvent.click(screen.getByText('Criar prova'));
    expect(await screen.findByText('Informe latitude e longitude juntas.')).toBeTruthy();
    expect(ev.saveRunEvent).not.toHaveBeenCalled();
  });

  it('editar: abre preenchido e salva com o id; prova duplicada mostra erro amigável', async () => {
    ev.saveRunEvent.mockRejectedValue({ code: '23505', message: 'dup' });
    render(<RunEvents />);
    await screen.findByText('Prova 1');
    fireEvent.click(screen.getByText('Editar'));
    expect(screen.getByText('Editar: Prova 1')).toBeTruthy();
    fireEvent.click(screen.getByText('Salvar'));
    await waitFor(() => expect(ev.saveRunEvent).toHaveBeenCalledWith('e1', expect.objectContaining({ name: 'Prova 1', state: 'ES', distances: [5, 10.5] })));
    expect(await screen.findByText('Erro: Essa prova já está cadastrada.')).toBeTruthy();
  });

  it('mostra mais quando passa de 50 provas', async () => {
    ev.fetchRunEventsAdmin.mockResolvedValue(Array.from({ length: 60 }, (_, i) => mk(i + 1)));
    render(<RunEvents />);
    await screen.findByText('Prova 1');
    expect(screen.queryByText('Prova 60')).toBeNull();
    fireEvent.click(screen.getByText('Mostrar mais (10 restantes)'));
    expect(screen.getByText('Prova 60')).toBeTruthy();
  });
});
