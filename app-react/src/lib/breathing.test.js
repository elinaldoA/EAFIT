import { describe, it, expect, vi } from 'vitest';

vi.mock('./supabase', () => ({ db: {} }));

import { TECHNIQUES, cycleSeconds, sessionSeconds, phaseAt, orbScale, summarizeBreathing, techniqueByKey } from './breathing';

describe('técnicas', () => {
  it('todas têm ciclo positivo e chave única', () => {
    expect(new Set(TECHNIQUES.map(x => x.key)).size).toBe(TECHNIQUES.length);
    for (const x of TECHNIQUES) expect(cycleSeconds(x.pattern)).toBeGreaterThan(0);
  });
  it('as chaves batem com as aceitas pelo banco', () => {
    expect(TECHNIQUES.map(x => x.key).sort()).toEqual(['478', 'box', 'coerente', 'relax']);
    expect(techniqueByKey('nada')).toBeNull();
  });
});

describe('sessionSeconds', () => {
  it('arredonda para ciclos inteiros', () => {
    expect(sessionSeconds([4, 7, 8, 0], 3)).toBe(171); // ciclo de 19 s × 9
    expect(sessionSeconds([4, 4, 4, 4], 1)).toBe(64); // ciclo de 16 s × 4
    expect(sessionSeconds([5, 0, 5, 0], 1)).toBe(60);
  });
  it('sempre ao menos um ciclo', () => {
    expect(sessionSeconds([4, 7, 8, 0], 0)).toBe(19);
    expect(sessionSeconds([0, 0, 0, 0], 3)).toBe(0);
  });
});

describe('phaseAt', () => {
  const p = [4, 7, 8, 0];
  it('segue as fases do 4-7-8', () => {
    expect(phaseAt(p, 0)).toEqual({ phase: 0, left: 4, length: 4, cycle: 0 });
    expect(phaseAt(p, 3500)).toEqual({ phase: 0, left: 1, length: 4, cycle: 0 });
    expect(phaseAt(p, 4000)).toEqual({ phase: 1, left: 7, length: 7, cycle: 0 });
    expect(phaseAt(p, 11000)).toEqual({ phase: 2, left: 8, length: 8, cycle: 0 });
    expect(phaseAt(p, 18999)).toEqual({ phase: 2, left: 1, length: 8, cycle: 0 });
  });
  it('volta ao início no ciclo seguinte', () => {
    expect(phaseAt(p, 19000)).toEqual({ phase: 0, left: 4, length: 4, cycle: 1 });
  });
  it('pula fases de 0 segundos', () => {
    expect(phaseAt([5, 0, 5, 0], 5000).phase).toBe(2);
  });
  it('ciclo vazio ou tempo negativo', () => {
    expect(phaseAt([0, 0, 0, 0], 100)).toBeNull();
    expect(phaseAt(p, -50).phase).toBe(0);
  });
});

describe('orbScale', () => {
  it('cheio ao inspirar e segurar, menor ao expirar', () => {
    expect(orbScale(0)).toBe(1);
    expect(orbScale(1)).toBe(1);
    expect(orbScale(2)).toBeLessThan(1);
    expect(orbScale(3)).toBeLessThan(1);
  });
});

describe('summarizeBreathing', () => {
  const rows = [
    { session_date: '2027-03-18', technique: 'box', seconds: 180 },
    { session_date: '2027-03-18', technique: '478', seconds: 190 },
    { session_date: '2027-03-15', technique: 'relax', seconds: 60 },
    { session_date: '2027-03-01', technique: 'box', seconds: 600 },
  ];
  it('conta só a semana, em minutos e dias distintos', () => {
    expect(summarizeBreathing(rows, '2027-03-18', 7)).toEqual({ sessions: 3, minutes: 7, days: 2 });
  });
  it('vazio', () => {
    expect(summarizeBreathing([], '2027-03-18')).toEqual({ sessions: 0, minutes: 0, days: 0 });
  });
});
