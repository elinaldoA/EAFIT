// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';

const h = vi.hoisted(() => ({ toast: vi.fn(), api: {}, charges: {}, send: vi.fn(), sessions: vi.fn() }));

vi.mock('../lib/supabase', () => ({ db: {} }));
vi.mock('../context/useToast', () => ({ useToast: () => h.toast }));
vi.mock('../data/treinoData', async orig => ({ ...(await orig()), todayDate: () => '2026-11-30' }));
vi.mock('../lib/trainerAppointments', async importActual => ({
  ...(await importActual()),
  fetchTrainerAppointments: (...a) => h.api.fetch(...a),
  createAppointment: (...a) => h.api.create(...a),
  createAppointmentSeries: (...a) => h.api.series(...a),
}));
vi.mock('../lib/trainerCharges', async importActual => ({
  ...(await importActual()),
  fetchTrainerCharges: (...a) => h.charges.fetch(...a),
}));
vi.mock('../lib/trainerMessages', async importActual => ({ ...(await importActual()), sendMessage: (...a) => h.send(...a) }));
vi.mock('../lib/trainerInsights', async importActual => ({ ...(await importActual()), fetchClientSessions: (...a) => h.sessions(...a) }));

import ClientAppointments from './ClientAppointments';
import ClientCharges from './ClientCharges';
import ClientSessions from './ClientSessions';
import RevenueCard from './RevenueCard';

const CLIENT = { id: 'c1', name: 'Ana' };

beforeEach(() => {
  h.toast.mockReset();
  h.api = {
    fetch: vi.fn().mockResolvedValue([]),
    create: vi.fn().mockResolvedValue(undefined),
    series: vi.fn().mockResolvedValue({ created: 4, failed: null, total: 4 }),
  };
  h.charges = { fetch: vi.fn().mockResolvedValue([]) };
  h.send.mockReset().mockResolvedValue(1);
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('aula toda semana', () => {
  async function fill() {
    render(<ClientAppointments client={CLIENT} />);
    await screen.findByText('Nenhuma aula marcada.');
    fireEvent.change(screen.getByLabelText('Data e hora'), { target: { value: '2026-12-01T18:00' } });
  }

  it('sem repetir, marca uma aula só', async () => {
    await fill();
    fireEvent.click(screen.getByRole('button', { name: 'Marcar aula e avisar o aluno' }));
    await waitFor(() => expect(h.api.create).toHaveBeenCalled());
    expect(h.api.series).not.toHaveBeenCalled();
  });

  it('repetindo, marca a série e avisa quantas', async () => {
    await fill();
    fireEvent.change(screen.getByLabelText('Repetir'), { target: { value: '4' } });
    fireEvent.click(screen.getByRole('button', { name: 'Marcar 4 aulas e avisar o aluno' }));
    await waitFor(() => expect(h.api.series).toHaveBeenCalledWith('c1', expect.objectContaining({ weeks: 4, duration: 60 })));
    expect(h.toast).toHaveBeenCalledWith('📅 4 aulas marcadas. O aluno foi avisado');
    expect(h.api.create).not.toHaveBeenCalled();
  });

  it('se parar no meio, diz quantas ficaram', async () => {
    h.api.series.mockResolvedValue({ created: 2, failed: new Error('too_many'), total: 5 });
    await fill();
    fireEvent.change(screen.getByLabelText('Repetir'), { target: { value: '6' } });
    fireEvent.click(screen.getByRole('button', { name: /Marcar 6 aulas/ }));
    expect(await screen.findByRole('alert')).toHaveProperty('textContent', expect.stringContaining('Marquei 2 de 5 aulas.'));
  });
});

describe('renovar mensalidade', () => {
  const mk = (id, due, status = 'paid') => ({ id, clientId: 'c1', name: 'Ana', description: 'Mensalidade', amount: 15000, due, status, paidAt: status === 'paid' ? `${due}T12:00:00Z` : null, method: 'pix', note: '' });

  it('preenche a cobrança a partir da última, um mês depois', async () => {
    h.charges.fetch.mockResolvedValue([mk('1', '2026-10-10'), mk('2', '2026-11-10'), mk('3', '2026-12-10', 'open')]);
    render(<ClientCharges client={CLIENT} />);
    fireEvent.click(await screen.findByText('🔁 Renovar mensalidade (mesmo valor, próximo mês)'));
    expect(screen.getByPlaceholderText('Descrição (ex.: Mensalidade)').value).toBe('Mensalidade');
    expect(screen.getByPlaceholderText('Valor (R$)').value).toBe('150,00');
    expect(screen.getByLabelText('Vencimento').value).toBe('2027-01-10');
    expect(screen.getByLabelText('Repetir').value).toBe('3');
  });

  it('sem cobranças não oferece renovar', async () => {
    render(<ClientCharges client={CLIENT} />);
    await screen.findByText('Nenhuma cobrança registrada.');
    expect(screen.queryByText(/Renovar mensalidade/)).toBeNull();
  });
});

describe('comentar um exercício do aluno', () => {
  it('abre a caixa com o contexto e manda como recado ao aluno', async () => {
    h.sessions.mockResolvedValue([{
      id: 's1', date: '2026-11-25', day: 'Quarta', completed: true, duration: 3000, rating: 4, notes: '',
      sets: [{ exercise: 'Supino Reto', n: 1, carga: '60', reps: '8' }],
    }]);
    render(<ClientSessions clientId="c1" />);
    fireEvent.click(await screen.findByText(/Quarta/, { selector: '.challenge__title' }));
    fireEvent.click(await screen.findByLabelText('Comentar Supino Reto com o aluno'));
    const box = screen.getByLabelText('Mensagem');
    expect(box.value).toMatch(/^Sobre Supino Reto \(/);
    fireEvent.change(box, { target: { value: `${box.value}desça mais devagar` } });
    fireEvent.click(screen.getByRole('button', { name: 'Enviar comentário' }));
    await waitFor(() => expect(h.send).toHaveBeenCalledWith(['c1'], expect.stringContaining('desça mais devagar')));
  });
});

describe('RevenueCard', () => {
  const charges = [
    { clientId: 'a', amount: 10000, due: '2026-11-05', status: 'paid', paidAt: '2026-11-04T12:00:00' },
    { clientId: 'a', amount: 10000, due: '2026-12-05', status: 'open' },
  ];
  it('mostra os meses, o recebido e o previsto, e exporta', () => {
    const onExport = vi.fn();
    render(<RevenueCard charges={charges} today="2026-11-30" onExport={onExport} />);
    expect(screen.getAllByRole('listitem')).toHaveLength(8);
    expect(screen.getByText(/Recebido nesse período: R\$\s?100,00\. Previsto para os próximos meses: R\$\s?100,00\./)).toBeTruthy();
    fireEvent.click(screen.getByText('📥 CSV'));
    expect(onExport).toHaveBeenCalled();
  });
  it('sem cobranças não aparece', () => {
    const { container } = render(<RevenueCard charges={[]} today="2026-11-30" />);
    expect(container.firstChild).toBeNull();
  });
});
