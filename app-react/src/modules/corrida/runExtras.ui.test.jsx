// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';

const h = vi.hoisted(() => ({ toast: vi.fn() }));

vi.mock('../../lib/supabase', () => ({ db: {} }));
vi.mock('../../context/useToast', () => ({ useToast: () => h.toast }));
vi.mock('../../lib/modalRoot', () => ({ getModalRoot: () => document.body }));
vi.mock('../../hooks/useBackToClose', () => ({ useBackToClose: () => {} }));
vi.mock('./RunFitness', () => ({ default: () => null }));
vi.mock('./MonthlyBadges', () => ({ default: () => null }));
vi.mock('./RunHeatmap', () => ({ default: () => null }));
vi.mock('./RunSegments', () => ({ default: () => null }));

import RunCompare from './RunCompare';
import GuidedSetup from './GuidedSetup';
import RunInsights from './RunInsights';
import { RunGoalSection } from './RunProfile';
import { todayDate } from '../../data/treinoData';

beforeEach(() => { vi.clearAllMocks(); localStorage.clear(); });
afterEach(cleanup);

const RUNS = [
  { id: 'r1', run_date: '2026-10-05', title: 'Parque', distance_m: 5000, duration_s: 1500, splits: [290, 300, 305, 300, 305], hr: { avg: 150, max: 170 } },
  { id: 'r2', run_date: '2026-09-28', title: 'Orla', distance_m: 5050, duration_s: 1560, splits: [300, 310, 300, 310, 320], hr: { avg: 158, max: 175 } },
  { id: 'r3', run_date: '2026-09-20', title: 'Longa', distance_m: 15000, duration_s: 5400, splits: [] },
];

describe('RunCompare', () => {
  it('começa com a mais recente e a anterior de distância parecida e mostra a comparação', () => {
    render(<RunCompare runs={RUNS} onClose={vi.fn()} />);
    expect(screen.getByLabelText('Corrida A').value).toBe('r1');
    expect(screen.getByLabelText('Corrida B').value).toBe('r2');
    expect(screen.getByText('5:00/km ✓')).toBeTruthy();
    expect(screen.getByText('5:09/km')).toBeTruthy();
    expect(screen.getByText('−1:00')).toBeTruthy(); // tempo A − B
    expect(screen.getByText(/A foi mais rápida em 4 km e B em 1 km \(de 5\)/)).toBeTruthy();
  });
  it('trocar a corrida B refaz a comparação e avisa quando as distâncias diferem muito', () => {
    render(<RunCompare runs={RUNS} onClose={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('Corrida B'), { target: { value: 'r3' } });
    expect(screen.getByText(/As distâncias são bem diferentes/)).toBeTruthy();
    expect(screen.getByText(/Sem tempo por km nas duas corridas/)).toBeTruthy();
  });
  it('a mesma corrida nos dois lados pede para escolher outra; fechar chama onClose', () => {
    const onClose = vi.fn();
    render(<RunCompare runs={RUNS} onClose={onClose} />);
    fireEvent.change(screen.getByLabelText('Corrida B'), { target: { value: 'r1' } });
    expect(screen.getByText('Escolha duas corridas diferentes.')).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Fechar'));
    expect(onClose).toHaveBeenCalled();
  });
  it('corrida ainda não sincronizada fica fora da lista', () => {
    render(<RunCompare runs={[...RUNS, { client_id: 'p1', run_date: '2026-10-06', distance_m: 1000, duration_s: 400, pending: true }]} onClose={vi.fn()} />);
    expect(screen.getByLabelText('Corrida A').querySelectorAll('option')).toHaveLength(3);
  });
});

describe('GuidedSetup: atalhos com os ritmos da pessoa', () => {
  const PACES = [
    { key: 'leve', label: 'Leve (conversa fácil)', from: 360, to: 405 },
    { key: 'ritmo', label: 'Ritmo (limiar)', from: 315, to: 330 },
    { key: 'intervalado', label: 'Intervalado (tiros)', from: 279, to: 294 },
  ];
  it('no ritmo alvo, o atalho preenche o ritmo com o meio da faixa', () => {
    render(<GuidedSetup gps onStart={vi.fn()} onCancel={vi.fn()} paces={PACES} />);
    fireEvent.click(screen.getByText('Ritmo alvo'));
    fireEvent.click(screen.getByText('Leve (conversa fácil): 6:23'));
    expect(screen.getByLabelText('Ritmo alvo (min/km)').value).toBe('6:23');
  });
  it('no intervalado, o atalho preenche o ritmo dos tiros', () => {
    render(<GuidedSetup gps onStart={vi.fn()} onCancel={vi.fn()} paces={PACES} />);
    fireEvent.click(screen.getByText('Intervalado (tiros): 4:47'));
    expect(screen.getByLabelText('Ritmo dos tiros (opcional)').value).toBe('4:47');
  });
  it('sem ritmos calculados, não há atalhos', () => {
    render(<GuidedSetup gps onStart={vi.fn()} onCancel={vi.fn()} />);
    expect(screen.queryByText(/Intervalado \(tiros\)/)).toBeNull();
  });
});

describe('RunInsights: metas da semana e ritmos de treino', () => {
  const today = todayDate();
  const runs = [{ id: 'x', run_date: today, distance_m: 5000, duration_s: 1500, splits: [], title: 'Hoje' }];
  it('mostra o progresso das metas de tempo e de corridas', () => {
    render(<RunInsights section="resumo" runs={runs} meta={{ runWeeklyMin: 100, runWeeklyRuns: 3 }} />);
    expect(screen.getByText('Metas da semana')).toBeTruthy();
    expect(screen.getByText('Minutos na semana')).toBeTruthy();
    expect(screen.getByText('25 / 100 · 25%')).toBeTruthy();
    expect(screen.getByText('Faltam 75 min')).toBeTruthy();
    expect(screen.getByText('1 / 3 · 33%')).toBeTruthy();
    expect(screen.getByText('Faltam 2 corridas')).toBeTruthy();
  });
  it('sem nenhuma meta definida, a seção de metas não aparece', () => {
    render(<RunInsights section="resumo" runs={runs} meta={{}} />);
    expect(screen.queryByText('Metas da semana')).toBeNull();
    expect(screen.queryByText('Metas de km')).toBeNull();
  });
  it('mostra as faixas de ritmo a partir do 5K previsto', () => {
    render(<RunInsights runs={runs} meta={{}} />);
    expect(screen.getByText('Seus ritmos de treino')).toBeTruthy();
    expect(screen.getAllByText('6:00–6:45 /km')).toHaveLength(2); // leve e longão têm a mesma faixa
    expect(screen.getByText('4:39–4:54 /km')).toBeTruthy();
  });
});

describe('RunGoalSection: metas de tempo e de corridas', () => {
  it('salva junto com as outras metas', async () => {
    const updateProfile = vi.fn().mockResolvedValue({});
    render(<RunGoalSection meta={{}} updateProfile={updateProfile} toast={h.toast} />);
    fireEvent.change(screen.getByLabelText('Minutos correndo por semana'), { target: { value: '90' } });
    fireEvent.change(screen.getByLabelText('Corridas por semana'), { target: { value: '3' } });
    fireEvent.click(screen.getByText('Salvar metas'));
    await waitFor(() => expect(updateProfile).toHaveBeenCalledWith(expect.objectContaining({ runWeeklyMin: 90, runWeeklyRuns: 3 })));
    expect(h.toast).toHaveBeenCalledWith('📅 Metas salvas!');
  });
  it('valor fora do limite avisa e não salva', async () => {
    const updateProfile = vi.fn();
    render(<RunGoalSection meta={{}} updateProfile={updateProfile} toast={h.toast} />);
    fireEvent.change(screen.getByLabelText('Corridas por semana'), { target: { value: '30' } });
    fireEvent.click(screen.getByText('Salvar metas'));
    expect(h.toast).toHaveBeenCalledWith('⚠️ Escolha uma meta de 1 a 14 corridas por semana, ou deixe em branco.');
    expect(updateProfile).not.toHaveBeenCalled();
  });
  it('mostra o que já está salvo e limpar apaga', async () => {
    const updateProfile = vi.fn().mockResolvedValue({});
    render(<RunGoalSection meta={{ runWeeklyMin: 120, runWeeklyRuns: 4 }} updateProfile={updateProfile} toast={h.toast} />);
    expect(screen.getByLabelText('Minutos correndo por semana').value).toBe('120');
    fireEvent.change(screen.getByLabelText('Minutos correndo por semana'), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText('Corridas por semana'), { target: { value: '' } });
    fireEvent.click(screen.getByText('Salvar metas'));
    await waitFor(() => expect(updateProfile).toHaveBeenCalledWith(expect.objectContaining({ runWeeklyMin: null, runWeeklyRuns: null })));
    expect(h.toast).toHaveBeenCalledWith('Metas removidas');
  });
});
