import { describe, it, expect } from 'vitest';
import { trainingPaces, weekCountProgress, TRAINING_PACES } from './runReadings';
import { parseCountGoal, weekGoals, MAX_WEEKLY_MIN, MAX_WEEKLY_RUNS } from './runProfileStats';
import { compareRuns, compareSplits, formatDelta, defaultPair, runLabel } from './runComparison';

const TODAY = '2026-10-08'; // quinta-feira; a semana começa em 2026-10-05

describe('ritmos de treino', () => {
  const five = { run_date: '2026-10-01', distance_m: 5000, duration_s: 1500, splits: [] };
  it('faixas do 5K previsto, do mais leve ao mais rápido', () => {
    const paces = trainingPaces([five], TODAY);
    expect(paces.map(p => p.key)).toEqual(TRAINING_PACES.map(p => p.key));
    const by = k => paces.find(p => p.key === k);
    expect(by('leve')).toMatchObject({ from: 360, to: 405 });
    expect(by('ritmo')).toMatchObject({ from: 315, to: 330 });
    expect(by('intervalado')).toMatchObject({ from: 279, to: 294 });
    expect(by('leve').from).toBeGreaterThan(by('intervalado').to);
    expect(by('leve').label).toBe('Leve (conversa fácil)');
  });
  it('sem corrida recente que sirva de base: lista vazia', () => {
    expect(trainingPaces([], TODAY)).toEqual([]);
    expect(trainingPaces([{ run_date: '2026-10-01', distance_m: 1500, duration_s: 600, splits: [] }], TODAY)).toEqual([]);
    expect(trainingPaces([{ ...five, run_date: '2025-01-01' }], TODAY)).toEqual([]);
  });
});

describe('metas da semana em tempo e número de corridas', () => {
  it('lê, limita e ignora o que vier torto', () => {
    expect(parseCountGoal('', 10)).toEqual({ value: null });
    expect(parseCountGoal(' 90 ', MAX_WEEKLY_MIN)).toEqual({ value: 90 });
    for (const bad of ['0', '-1', '2.5', 'abc', String(MAX_WEEKLY_MIN + 1)]) expect(parseCountGoal(bad, MAX_WEEKLY_MIN).error, bad).toBe(true);
    expect(parseCountGoal('15', MAX_WEEKLY_RUNS).error).toBe(true);
    expect(weekGoals({ runWeeklyMin: 120, runWeeklyRuns: '3' })).toEqual({ minutes: 120, runs: 3 });
    expect(weekGoals({ runWeeklyMin: 'x', runWeeklyRuns: 99 })).toEqual({ minutes: null, runs: null });
    expect(weekGoals(undefined)).toEqual({ minutes: null, runs: null });
  });
  it('progresso da semana só com as corridas de segunda até hoje', () => {
    const runs = [
      { run_date: '2026-10-04', duration_s: 3600 },   // semana passada
      { run_date: '2026-10-05', duration_s: 1800 },
      { run_date: '2026-10-07', duration_s: 2700 },
    ];
    expect(weekCountProgress(runs, TODAY, { minutes: 90, runs: 3 })).toEqual([
      { key: 'minutes', goal: 90, done: 75, pct: 83, left: 15 },
      { key: 'runs', goal: 3, done: 2, pct: 66, left: 1 },
    ]);
    expect(weekCountProgress(runs, TODAY, { minutes: 60, runs: null })).toEqual([{ key: 'minutes', goal: 60, done: 75, pct: 100, left: 0 }]);
    expect(weekCountProgress(runs, TODAY, { minutes: null, runs: null })).toEqual([]);
    expect(weekCountProgress([], TODAY, { runs: 2 })).toEqual([{ key: 'runs', goal: 2, done: 0, pct: 0, left: 2 }]);
  });
});

describe('comparar corridas', () => {
  const a = { id: 'a', run_date: '2026-10-05', distance_m: 5000, duration_s: 1500, splits: [290, 300, 305, 300, 305], hr: { avg: 150, max: 170 }, elev_gain_m: 40 };
  const b = { id: 'b', run_date: '2026-09-28', distance_m: 5050, duration_s: 1560, splits: [300, 310, 300, 310, 320], hr: { avg: 158, max: 175 }, elev_gain_m: 55 };

  it('compara distância, tempo, ritmo, FC e subida; menor tempo ganha', () => {
    const c = compareRuns(a, b);
    expect(c.distanceDelta).toBe(-50);
    expect(c.durationDelta).toBe(-60);
    expect(c.paceA).toBe(300);
    expect(c.paceB).toBe(309);
    expect(c.paceDelta).toBe(-9);
    expect(c.paceWinner).toBe('a');
    expect(c.hrDelta).toBe(-8);
    expect(c.elevDelta).toBe(-15);
    expect(c.sameDistance).toBe(true);
  });
  it('km a km: só os km que as duas têm, com quem foi mais rápido em cada um', () => {
    const rows = compareSplits(a, { ...b, splits: [300, 310, 295] });
    expect(rows).toHaveLength(3);
    expect(rows.map(r => r.winner)).toEqual(['a', 'a', 'b']);
    expect(rows[0]).toMatchObject({ km: 1, a: 290, b: 300, delta: -10 });
    const c = compareRuns(a, b);
    expect(c.fasterKms).toEqual({ a: 4, b: 1 });
    expect(compareSplits({}, a)).toEqual([]);
  });
  it('sem GPS, sem FC e sem subida: só o que existe; empate não tem vencedor', () => {
    const c = compareRuns({ distance_m: 5000, duration_s: 1500 }, { distance_m: 5000, duration_s: 1500 });
    expect(c.splits).toEqual([]);
    expect(c.hrDelta).toBeNull();
    expect(c.elevDelta).toBeNull();
    expect(c.paceWinner).toBeNull();
    expect(c.durationDelta).toBe(0);
  });
  it('distâncias muito diferentes avisam que o ritmo compara melhor', () => {
    expect(compareRuns(a, { ...b, distance_m: 10000 }).sameDistance).toBe(false);
  });
  it('formata a diferença em tempo', () => {
    expect(formatDelta(0)).toBe('=');
    expect(formatDelta(12)).toBe('+0:12');
    expect(formatDelta(-65)).toBe('−1:05');
    expect(formatDelta(null)).toBe('–');
  });
  it('par inicial: a mais recente e a anterior de distância parecida', () => {
    const runs = [
      { id: '1', distance_m: 5000 }, { id: '2', distance_m: 12000 }, { id: '3', distance_m: 5200 }, { id: '4', distance_m: 5000, pending: true },
    ];
    expect(defaultPair(runs).map(r => r.id)).toEqual(['1', '3']);
    expect(defaultPair([{ id: '1', distance_m: 5000 }, { id: '2', distance_m: 20000 }]).map(r => r.id)).toEqual(['1', '2']);
    expect(defaultPair([{ id: '1', distance_m: 5000 }])).toBeNull();
    expect(defaultPair([])).toBeNull();
  });
  it('rótulo da corrida no seletor', () => {
    expect(runLabel({ run_date: '2026-10-05', title: 'Parque' })).toBe('2026-10-05 · Parque');
  });
});
