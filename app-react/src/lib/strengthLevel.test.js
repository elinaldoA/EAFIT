import { describe, it, expect } from 'vitest';
import { LIFTS, currentBodyweight, bestOneRm, strengthLevel } from './strengthLevel';

const supino = LIFTS.find(l => l.key === 'supino');

describe('currentBodyweight', () => {
  it('usa o registro mais recente e cai no peso do perfil', () => {
    expect(currentBodyweight([{ peso: 82 }, { peso: 80 }], '90')).toBe(80);
    expect(currentBodyweight([], '74,5')).toBe(74.5);
    expect(currentBodyweight([], '')).toBeNull();
  });
});

describe('bestOneRm', () => {
  it('ignora séries acima de 10 repetições e sem repetições', () => {
    expect(bestOneRm([{ carga: 60, reps: 10 }, { carga: 100, reps: 15 }, { carga: 200, reps: null }])).toBeCloseTo(80);
    expect(bestOneRm([{ carga: 100, reps: 12 }])).toBeNull();
  });
});

describe('strengthLevel', () => {
  it('classifica pela razão e diz quanto falta', () => {
    const r = strengthLevel(supino, 'M', 75, 80);
    expect(r.level).toBe(2); // 1,07× → Intermediário
    expect(r.nextKg).toBe(29); // 1,45 × 75 = 108,75
  });

  it('o limite exato já sobe de faixa', () => {
    expect(strengthLevel(supino, 'M', 80, 80).level).toBe(2);
    expect(strengthLevel(supino, 'M', 80, 59).level).toBe(0);
  });

  it('no topo não há próxima faixa', () => {
    const r = strengthLevel(supino, 'F', 60, 100);
    expect(r).toMatchObject({ level: 4, nextKg: null, pct: 100 });
  });

  it('sem sexo, peso ou carga não inventa nível', () => {
    expect(strengthLevel(supino, undefined, 80, 80)).toBeNull();
    expect(strengthLevel(supino, 'M', null, 80)).toBeNull();
    expect(strengthLevel(supino, 'M', 80, null)).toBeNull();
  });

  it('as faixas de cada levantamento só crescem', () => {
    LIFTS.forEach(l => ['M', 'F'].forEach(s => {
      expect([...l.ratios[s]].sort((a, b) => a - b)).toEqual(l.ratios[s]);
    }));
  });
});
