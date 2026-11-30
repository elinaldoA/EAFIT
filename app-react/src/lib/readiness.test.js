// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { readinessFromCheckins, readDeloadOverride, setDeloadOverride } from './readiness';
import { buildTrainingCoach } from './trainingCoach';
import { applyPeriodization } from './periodization';

const TODAY = '2026-11-30'; // segunda
const c = (checkin_date, energy, sleep) => ({ checkin_date, energy, sleep });

beforeEach(() => localStorage.clear());

describe('readinessFromCheckins', () => {
  it('energia e sono baixos em 3+ dias = prontidão baixa', () => {
    const r = readinessFromCheckins([c('2026-11-28', 2, 2), c('2026-11-29', 2, 3), c('2026-11-30', 1, 2)], TODAY);
    expect(r.low).toBe(true);
    expect(r.days).toBe(3);
    expect(r.avg).toBe(2);
  });

  it('poucos check-ins não decidem nada', () => {
    expect(readinessFromCheckins([c('2026-11-29', 1, 1), c('2026-11-30', 1, 1)], TODAY)).toEqual({ low: false, avg: null, days: 2 });
  });

  it('dias bons ou fora da janela não contam', () => {
    const r = readinessFromCheckins([c('2026-11-20', 1, 1), c('2026-11-21', 1, 1), c('2026-11-28', 4, 4), c('2026-11-29', 5, 4), c('2026-11-30', 3, 3)], TODAY);
    expect(r.low).toBe(false);
    expect(r.days).toBe(3);
  });
});

describe('semana leve escolhida', () => {
  it('vale a semana inteira e some na seguinte', () => {
    setDeloadOverride(true, '2026-11-30');
    expect(readDeloadOverride('2026-11-30')).toBe(true);
    expect(readDeloadOverride('2026-12-05')).toBe(true); // sábado da mesma semana (dom 29/11 a sáb 5/12)
    expect(readDeloadOverride('2026-12-06')).toBe(false);
    setDeloadOverride(false, '2026-11-30');
    expect(readDeloadOverride('2026-11-30')).toBe(false);
  });

  it('reduz as séries de força a 60% e marca o exercício', () => {
    const out = applyPeriodization([{ dia: 'Segunda', exercicios: [{ nome: 'Supino', series: '5' }, { nome: 'Prancha', series: '1' }], pos: [] }], { deload: true });
    expect(out[0].exercicios[0]).toMatchObject({ series: '3', seriesPlanned: '5', deload: true });
    expect(out[0].exercicios[1].series).toBe('1');
  });
});

describe('assistente do dia com a prontidão', () => {
  const today = { hasSets: true, done: false, started: false, quick: false };
  it('sugere a semana leve quando a prontidão está baixa', () => {
    const coach = buildTrainingCoach({ today, readiness: { low: true, avg: 2, days: 4 } });
    expect(coach).toMatchObject({ kind: 'deload_checkin', tone: 'warn', avg: 2, days: 4 });
  });
  it('não sugere se já é semana leve nem sem prontidão baixa', () => {
    expect(buildTrainingCoach({ today, readiness: { low: true, avg: 2, days: 4 }, deload: { active: true, source: 'checkin' } }).kind).toBe('deload_week');
    expect(buildTrainingCoach({ today, readiness: { low: false } })).toBeNull();
  });
  it('energia e sono baixos no dia seguem tendo prioridade', () => {
    const coach = buildTrainingCoach({ today, checkin: { energy: 1, sleep: 1 }, readiness: { low: true, avg: 1.5, days: 3 } });
    expect(coach.kind).toBe('low_energy');
  });
});
