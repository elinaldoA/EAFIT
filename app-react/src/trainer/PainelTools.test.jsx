// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, act } from '@testing-library/react';

const h = vi.hoisted(() => ({ toast: vi.fn(), api: {}, dl: { csv: vi.fn(), ics: vi.fn() } }));

vi.mock('../lib/supabase', () => ({ db: {} }));
vi.mock('../context/useToast', () => ({ useToast: () => h.toast }));
vi.mock('../data/treinoData', () => ({ todayDate: () => '2026-11-30' }));
vi.mock('../components/Skeleton', () => ({ default: () => <div data-testid="skeleton" /> }));
vi.mock('../components/PartnerCampaignsCard', () => ({ default: () => null }));
vi.mock('../lib/trainer', async importActual => ({ ...(await importActual()), fetchTrainerCode: () => Promise.resolve('P7K2QX') }));
vi.mock('../lib/trainerRoster', async importActual => ({ ...(await importActual()), fetchRoster: () => Promise.resolve(h.api.roster) }));
vi.mock('../lib/trainerMessages', async importActual => ({ ...(await importActual()), fetchUnreadReplies: () => Promise.resolve({}) }));
vi.mock('../lib/trainerAppointments', async importActual => ({ ...(await importActual()), fetchTrainerAppointments: () => Promise.resolve(h.api.appts) }));
vi.mock('../lib/trainerCharges', async importActual => ({ ...(await importActual()), fetchTrainerCharges: () => Promise.resolve(h.api.charges) }));
vi.mock('../lib/trainerInvite', async importActual => ({ ...(await importActual()), fetchInviteStats: () => Promise.resolve(null) }));
vi.mock('../lib/trainerPlan', async importActual => ({
  ...(await importActual()),
  renewPlan: (...a) => h.api.renewPlan(...a),
  renewPlans: (...a) => h.api.renewPlans(...a),
}));
vi.mock('../lib/trainerTools', async importActual => ({
  ...(await importActual()),
  downloadCsv: (...a) => h.dl.csv(...a),
  downloadIcs: (...a) => h.dl.ics(...a),
}));

import PainelPage from './PainelPage';

const base = { paused: false, weeklyGoal: null, planName: 'P', planDays: 3, planEnd: '2026-11-20', planByMe: true, pain7: 0, tags: [], recent: [], since: '2026-09-01', last_day: '2026-11-29', days7: 3, days30: 10 };
const mk = (id, due, status = 'paid', clientId = 'c1') => ({ id, clientId, name: 'Ana', description: 'Mensalidade', amount: 15000, due, status, paidAt: status === 'paid' ? `${due}T12:00:00Z` : null, method: 'pix', note: '' });

beforeEach(() => {
  h.toast.mockReset(); h.dl.csv.mockReset(); h.dl.ics.mockReset();
  h.api = {
    roster: [{ ...base, id: 'c1', name: 'Ana' }, { ...base, id: 'c2', name: 'Bruno' }, { ...base, id: 'c3', name: 'Caio', planEnd: '2027-03-01' }],
    appts: [], charges: [],
    renewPlan: vi.fn().mockResolvedValue({}),
    renewPlans: vi.fn().mockResolvedValue({ ok: ['c1', 'c2'], failed: [] }),
  };
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); });

const setup = () => render(<PainelPage userName="Carla Dias" onOpenClient={vi.fn()} onNavigate={vi.fn()} onQueueLoaded={vi.fn()} />);

describe('renovar vários planos de uma vez', () => {
  it('só renova depois dos 6 segundos, de todos os que vencem', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    setup();
    const btn = await screen.findByRole('button', { name: '🔄 Renovar os 2 planos de uma vez' });
    fireEvent.click(btn);
    expect(h.api.renewPlans).not.toHaveBeenCalled();
    await act(async () => { await vi.advanceTimersByTimeAsync(6100); });
    expect(h.api.renewPlans).toHaveBeenCalledWith(['c1', 'c2']);
    expect(h.toast).toHaveBeenCalledWith('✅ 2 planos renovados');
  });

  it('desfazer cancela a renovação em lote', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    setup();
    fireEvent.click(await screen.findByRole('button', { name: '🔄 Renovar os 2 planos de uma vez' }));
    const undo = h.toast.mock.calls.find(c => c[0] === 'Renovando 2 planos…')[2].action;
    act(() => undo.onClick());
    await act(async () => { await vi.advanceTimersByTimeAsync(7000); });
    expect(h.api.renewPlans).not.toHaveBeenCalled();
  });

  it('com um plano só, fica o botão individual', async () => {
    h.api.roster = [{ ...base, id: 'c1', name: 'Ana' }];
    setup();
    await screen.findByRole('button', { name: 'Renovar plano de Ana' });
    expect(screen.queryByText(/de uma vez/)).toBeNull();
  });

  it('avisa quantos não deu para renovar', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    h.api.renewPlans.mockResolvedValue({ ok: ['c1'], failed: [{ id: 'c2', error: new Error('no_duration') }] });
    setup();
    fireEvent.click(await screen.findByRole('button', { name: '🔄 Renovar os 2 planos de uma vez' }));
    await act(async () => { await vi.advanceTimersByTimeAsync(6100); });
    expect(h.toast).toHaveBeenCalledWith('✅ 1 planos renovados · 1 não deu para renovar (abra a ficha)');
  });
});

describe('mensalidade acabando na fila', () => {
  it('aluno com série terminando em dias aparece com o motivo', async () => {
    h.api.roster = [{ ...base, id: 'c1', name: 'Ana', planEnd: '2027-03-01' }];
    h.api.charges = [mk('1', '2026-10-10'), mk('2', '2026-11-10'), mk('3', '2026-12-04', 'open')];
    setup();
    expect(await screen.findByText(/Mensalidade termina em 4 dias: renovar\?/)).toBeTruthy();
  });
});

describe('exportações do painel', () => {
  it('cobranças em CSV e agenda em .ics', async () => {
    h.api.roster = [{ ...base, id: 'c1', name: 'Ana', planEnd: '2027-03-01' }];
    h.api.charges = [mk('1', '2026-11-10')];
    h.api.appts = [{ id: 'a1', clientId: 'c1', name: 'Ana', starts: '2099-12-01T21:00:00Z', duration: 60, place: '', note: '', status: 'confirmed' }];
    setup();
    fireEvent.click((await screen.findAllByText('📥 Baixar cobranças (CSV)'))[0]);
    expect(h.dl.csv).toHaveBeenCalledWith(expect.stringContaining('Mensalidade'), 'eafit-cobrancas-2026-11-30.csv');
    fireEvent.click(await screen.findByText('📅 Exportar agenda (.ics)'));
    expect(h.dl.ics).toHaveBeenCalledWith(expect.stringContaining('BEGIN:VCALENDAR'));
  });

  it('sem aulas não há botão de agenda', async () => {
    setup();
    await screen.findByText('Nenhuma aula marcada. Marque pela ficha do aluno, na aba Plano.');
    expect(screen.queryByText('📅 Exportar agenda (.ics)')).toBeNull();
  });
});
