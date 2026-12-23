// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const { rc } = vi.hoisted(() => ({
  rc: {
    fetchRunChallengesAdmin: vi.fn(), saveRunChallenge: vi.fn(), setRunChallengeActive: vi.fn(),
    deleteRunChallenge: vi.fn(), fetchRunChallengeReport: vi.fn(), removeRunChallengeMember: vi.fn(),
  },
}));

vi.mock('../lib/supabase', () => ({ db: {} }));
vi.mock('../lib/community', async orig => ({ ...(await orig()), todayStr: () => '2026-10-08' }));
vi.mock('../lib/runChallenges', async orig => ({ ...(await orig()), ...rc }));

import RunChallenges from './RunChallenges';

const rows = [
  { id: 'c1', title: 'Outubro 100 km', description: 'Na rua ou esteira', metric: 'km', goal: 100, start_date: '2026-10-01', end_date: '2026-10-31', active: true, members: 5 },
  { id: 'c2', title: 'Setembro', description: null, metric: 'runs', goal: 12, start_date: '2026-09-01', end_date: '2026-09-30', active: false, members: 2 },
];

const wrap = (props = {}) => render(<MemoryRouter><RunChallenges {...props} /></MemoryRouter>);

beforeEach(() => {
  vi.clearAllMocks();
  window.scrollTo = vi.fn();
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  rc.fetchRunChallengesAdmin.mockResolvedValue(rows);
  rc.saveRunChallenge.mockResolvedValue();
  rc.setRunChallengeActive.mockResolvedValue();
  rc.deleteRunChallenge.mockResolvedValue();
  rc.removeRunChallengeMember.mockResolvedValue();
  rc.fetchRunChallengeReport.mockResolvedValue([
    { userId: 'u1', name: 'Ana', email: 'ana@x.com', value: 120, rank: 1 },
    { userId: 'u2', name: 'Bia', email: 'bia@x.com', value: 30.5, rank: 2 },
  ]);
});

describe('RunChallenges', () => {
  it('mostra carregamento e depois a lista, situação e indicadores', async () => {
    wrap();
    expect(screen.getByRole('status')).toBeTruthy();
    expect(await screen.findByText('Outubro 100 km')).toBeTruthy();
    expect(screen.getByText('Desafios do Run')).toBeTruthy();
    expect(screen.getByText('em andamento')).toBeTruthy();
    expect(screen.getByText('encerrado')).toBeTruthy();
    expect(screen.getByText('escondido')).toBeTruthy();
    expect(screen.getByText('Desafios em andamento').previousSibling.textContent).toBe('1');
    expect(screen.getByText('Participantes em andamento').previousSibling.textContent).toBe('5');
    expect(screen.getByText('Desafios criados').previousSibling.textContent).toBe('2');
    expect(screen.getByText('100 km')).toBeTruthy();
  });

  it('estado vazio', async () => {
    rc.fetchRunChallengesAdmin.mockResolvedValue([]);
    wrap();
    expect(await screen.findByText('Nenhum desafio criado ainda.')).toBeTruthy();
    expect(screen.getByText('Desafios criados').previousSibling.textContent).toBe('0');
  });

  it('erro de carregamento mostra alerta no lugar da tela', async () => {
    rc.fetchRunChallengesAdmin.mockRejectedValue(new Error('Failed to fetch'));
    wrap();
    expect((await screen.findByRole('alert')).textContent).toBe('Failed to fetch');
    expect(screen.queryByText('Novo desafio')).toBeNull();
  });

  it('falha no recarregamento mantém a lista e avisa, com "Tentar de novo"', async () => {
    rc.fetchRunChallengesAdmin.mockResolvedValueOnce(rows).mockRejectedValueOnce(new Error('Failed to fetch'));
    wrap();
    await screen.findByText('Outubro 100 km');
    fireEvent.click(screen.getAllByText('Apagar')[0]);
    await waitFor(() => expect(rc.deleteRunChallenge).toHaveBeenCalledWith('c1', 'run'));
    const alert = await screen.findByText(/Não deu para atualizar a lista/);
    expect(alert.textContent).toContain('Motivo: Failed to fetch');
    expect(screen.getByText('Outubro 100 km')).toBeTruthy();
    expect(screen.getByText('Novo desafio')).toBeTruthy();
    expect(screen.getByText('Desafio apagado.')).toBeTruthy();
    fireEvent.click(screen.getByText('Tentar de novo'));
    await waitFor(() => expect(screen.queryByText(/Não deu para atualizar a lista/)).toBeNull());
    expect(rc.fetchRunChallengesAdmin).toHaveBeenCalledTimes(3);
  });

  it('migration pendente vira mensagem amigável', async () => {
    rc.fetchRunChallengesAdmin.mockRejectedValue({ code: '42P01', message: 'x' });
    wrap();
    expect((await screen.findByRole('alert')).textContent).toMatch(/aplique a migration 20270301010000/);
  });

  it('versão Walk usa tabela e métricas próprias', async () => {
    wrap({ sport: 'walk' });
    expect(await screen.findByText('Desafios do Walk')).toBeTruthy();
    expect(rc.fetchRunChallengesAdmin).toHaveBeenCalledWith('walk');
    fireEvent.click(screen.getByText('Novo desafio'));
    expect(screen.getByText('Novo desafio do Walk')).toBeTruthy();
    expect(screen.getByText('Passos')).toBeTruthy();
  });

  it('criar: valida campos e não chama o banco', async () => {
    wrap();
    await screen.findByText('Outubro 100 km');
    fireEvent.click(screen.getByText('Novo desafio'));
    fireEvent.click(screen.getByText('Criar desafio'));
    expect(await screen.findByText(/Nome de 3 a 60/)).toBeTruthy();
    expect(screen.getByText('Informe uma meta maior que zero.')).toBeTruthy();
    expect(screen.getByText('Informe o fim.')).toBeTruthy();
    expect(rc.saveRunChallenge).not.toHaveBeenCalled();
  });

  it('criar: salva, fecha o formulário e recarrega', async () => {
    wrap();
    await screen.findByText('Outubro 100 km');
    fireEvent.click(screen.getByText('Novo desafio'));
    const form = screen.getByText('Novo desafio do Run').closest('form');
    const [title, , goal] = within(form).getAllByRole('textbox');
    fireEvent.change(title, { target: { value: 'Novembro 50 km' } });
    fireEvent.change(goal, { target: { value: '50' } });
    const dates = form.querySelectorAll('input[type="date"]');
    fireEvent.change(dates[1], { target: { value: '2026-11-30' } });
    fireEvent.click(screen.getByText('Criar desafio'));
    await waitFor(() => expect(rc.saveRunChallenge).toHaveBeenCalled());
    const [id, value, sport] = rc.saveRunChallenge.mock.calls[0];
    expect(id).toBeUndefined();
    expect(sport).toBe('run');
    expect(value).toMatchObject({ title: 'Novembro 50 km', metric: 'km', goal: 50, start_date: '2026-10-08', end_date: '2026-11-30' });
    expect(await screen.findByText('Salvo.')).toBeTruthy();
    expect(screen.queryByText('Novo desafio do Run')).toBeNull();
    expect(rc.fetchRunChallengesAdmin).toHaveBeenCalledTimes(2);
  });

  it('criar: erro do banco fica no formulário e ele continua aberto', async () => {
    rc.saveRunChallenge.mockRejectedValue(new Error('row-level security'));
    wrap();
    await screen.findByText('Outubro 100 km');
    fireEvent.click(screen.getByText('Novo desafio'));
    const form = screen.getByText('Novo desafio do Run').closest('form');
    fireEvent.change(within(form).getAllByRole('textbox')[0], { target: { value: 'Novembro' } });
    fireEvent.change(within(form).getAllByRole('textbox')[2], { target: { value: '50' } });
    fireEvent.change(form.querySelectorAll('input[type="date"]')[1], { target: { value: '2026-10-20' } });
    fireEvent.click(screen.getByText('Criar desafio'));
    expect((await screen.findByText(/Seu papel não permite gerenciar os desafios/)).textContent).toMatch(/^Erro:/);
    expect(screen.getByText('Novo desafio do Run')).toBeTruthy();
  });

  it('editar: abre preenchido e salva com o id', async () => {
    wrap();
    await screen.findByText('Outubro 100 km');
    fireEvent.click(screen.getAllByText('Editar')[0]);
    expect(screen.getByText('Editar: Outubro 100 km')).toBeTruthy();
    fireEvent.click(screen.getByText('Salvar'));
    await waitFor(() => expect(rc.saveRunChallenge).toHaveBeenCalledWith('c1', expect.objectContaining({ title: 'Outubro 100 km', goal: 100 }), 'run'));
  });

  it('cancelar fecha o formulário', async () => {
    wrap();
    await screen.findByText('Outubro 100 km');
    fireEvent.click(screen.getByText('Novo desafio'));
    fireEvent.click(screen.getByText('Cancelar'));
    expect(screen.queryByText('Novo desafio do Run')).toBeNull();
  });

  it('esconde e mostra o desafio no app', async () => {
    wrap();
    await screen.findByText('Outubro 100 km');
    fireEvent.click(screen.getByText('Esconder'));
    await waitFor(() => expect(rc.setRunChallengeActive).toHaveBeenCalledWith('c1', false, 'run'));
    expect(await screen.findByText('"Outubro 100 km" escondido do app.')).toBeTruthy();
    fireEvent.click(screen.getByText('Mostrar'));
    await waitFor(() => expect(rc.setRunChallengeActive).toHaveBeenCalledWith('c2', true, 'run'));
  });

  it('falha ao esconder mostra erro', async () => {
    rc.setRunChallengeActive.mockRejectedValue(new Error('offline'));
    wrap();
    await screen.findByText('Outubro 100 km');
    fireEvent.click(screen.getByText('Esconder'));
    expect((await screen.findByRole('alert')).textContent).toBe('Erro: offline');
  });

  it('apagar pede confirmação; cancelar não apaga', async () => {
    wrap();
    await screen.findByText('Outubro 100 km');
    window.confirm.mockReturnValueOnce(false);
    fireEvent.click(screen.getAllByText('Apagar')[0]);
    await new Promise(r => setTimeout(r, 20));
    expect(rc.deleteRunChallenge).not.toHaveBeenCalled();
    fireEvent.click(screen.getAllByText('Apagar')[0]);
    await waitFor(() => expect(rc.deleteRunChallenge).toHaveBeenCalledWith('c1', 'run'));
    expect(await screen.findByText('Desafio apagado.')).toBeTruthy();
    expect(window.confirm.mock.calls[1][0]).toContain('5 participante(s)');
  });

  it('ranking: abre, mostra meta batida, fecha', async () => {
    wrap();
    await screen.findByText('Outubro 100 km');
    fireEvent.click(screen.getAllByText('Ver ranking')[0]);
    expect(await screen.findByText('Ana')).toBeTruthy();
    expect(rc.fetchRunChallengeReport).toHaveBeenCalledWith('c1', 'run');
    expect(screen.getAllByText('meta batida')).toHaveLength(1);
    expect(screen.getByText('30,5 km')).toBeTruthy();
    fireEvent.click(screen.getByText('Ocultar ranking'));
    expect(screen.queryByText('Ana')).toBeNull();
  });

  it('ranking vazio e com erro', async () => {
    rc.fetchRunChallengeReport.mockResolvedValueOnce([]);
    wrap();
    await screen.findByText('Outubro 100 km');
    fireEvent.click(screen.getAllByText('Ver ranking')[0]);
    expect(await screen.findByText('Ninguém entrou ainda.')).toBeTruthy();
    fireEvent.click(screen.getByText('Ocultar ranking'));
    rc.fetchRunChallengeReport.mockRejectedValueOnce(new Error('timeout'));
    fireEvent.click(screen.getAllByText('Ver ranking')[0]);
    expect((await screen.findByRole('alert')).textContent).toBe('timeout');
  });

  it('ranking: tirar participante confirma, remove e recarrega', async () => {
    wrap();
    await screen.findByText('Outubro 100 km');
    fireEvent.click(screen.getAllByText('Ver ranking')[0]);
    await screen.findByText('Ana');
    fireEvent.click(screen.getAllByText('Tirar')[0]);
    await waitFor(() => expect(rc.removeRunChallengeMember).toHaveBeenCalledWith('c1', 'u1', 'run'));
    expect(rc.fetchRunChallengeReport).toHaveBeenCalledTimes(2);
  });
});
