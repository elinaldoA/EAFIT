import { describe, it, expect } from 'vitest';
import { trainingLoad, setEffort, statusOf } from './trainingLoad';
import { buildTrainingCoach } from './trainingCoach';

const TODAY = '2026-11-30';
const sets = (date, n, rir = null) => Array.from({ length: n }, () => ({ workout_date: date, rir }));

describe('setEffort', () => {
  it('até a falha pesa mais e com folga pesa menos', () => {
    expect(setEffort(0)).toBe(1.3);
    expect(setEffort(1)).toBe(1.15);
    expect(setEffort(2)).toBe(1);
    expect(setEffort(3)).toBe(0.8);
    expect(setEffort(null)).toBe(1);
    expect(setEffort('')).toBe(1);
  });
});

describe('trainingLoad', () => {
  // 4 semanas anteriores (27/10 a 23/11) com 20 séries cada; a atual vai de 24/11 a 30/11.
  const base = [
    ...sets('2026-11-20', 20), ...sets('2026-11-13', 20), ...sets('2026-11-06', 20), ...sets('2026-10-30', 20),
  ];

  it('semana no ritmo = ok', () => {
    const r = trainingLoad([...base, ...sets('2026-11-26', 20)], TODAY);
    expect(r).toMatchObject({ acute: 20, chronic: 20, ratio: 1, status: 'ok' });
  });

  it('salto brusco e semana parada', () => {
    expect(trainingLoad([...base, ...sets('2026-11-26', 34)], TODAY).status).toBe('spike');
    expect(trainingLoad([...base, ...sets('2026-11-26', 27)], TODAY).status).toBe('high');
    expect(trainingLoad([...base, ...sets('2026-11-26', 10)], TODAY).status).toBe('low');
  });

  it('esforço entra na conta', () => {
    const hard = trainingLoad([...base, ...sets('2026-11-26', 20, 0)], TODAY);
    expect(hard.acute).toBe(26);
    expect(hard.status).toBe('high');
  });

  it('sem histórico suficiente não opina', () => {
    expect(trainingLoad([], TODAY)).toBeNull();
    expect(trainingLoad(sets('2026-11-26', 20), TODAY)).toBeNull();
  });

  it('limites dos status', () => {
    expect(statusOf(0.79)).toBe('low');
    expect(statusOf(0.8)).toBe('ok');
    expect(statusOf(1.3)).toBe('ok');
    expect(statusOf(1.31)).toBe('high');
    expect(statusOf(1.51)).toBe('spike');
  });
});

describe('assistente do dia com a carga', () => {
  const today = { hasSets: true, done: false, started: false, quick: false };
  it('salto brusco vira observação, sem mandar subir carga', () => {
    const coach = buildTrainingCoach({ today, load: { status: 'spike', ratio: 1.6 } });
    expect(coach.notes).toContainEqual({ kind: 'load_spike', ratio: 1.6 });
  });
  it('carga normal não comenta', () => {
    expect(buildTrainingCoach({ today, load: { status: 'ok', ratio: 1 } })).toBeNull();
  });
});
