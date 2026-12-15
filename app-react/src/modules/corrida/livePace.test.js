import { describe, it, expect } from 'vitest';
import { currentPace, paceTrend, goalProjection } from './livePace';

// Pontos em graus*1e5 a cada `step` metros ao norte (1 grau de latitude ≈ 111 195 m).
const M = 1e5 / 111195;
const pt = (meters, t) => [Math.round(meters * M), 0, t];

describe('currentPace', () => {
  it('mede o ritmo dos últimos 30 s', () => {
    // 4 m/s (4:10/km) por 60 s: só os últimos 30 s entram.
    const seg = Array.from({ length: 13 }, (_, i) => pt(i * 20, i * 5));
    const p = currentPace([seg]);
    expect(p).toBeGreaterThanOrEqual(248);
    expect(p).toBeLessThanOrEqual(252);
  });
  it('reage a uma aceleração', () => {
    const slow = Array.from({ length: 7 }, (_, i) => pt(i * 15, i * 5)); // 3 m/s
    const fast = Array.from({ length: 7 }, (_, i) => pt(90 + (i + 1) * 25, 30 + (i + 1) * 5)); // 5 m/s
    expect(currentPace([[...slow, ...fast]])).toBeLessThan(220);
  });
  it('sem tempo nos pontos, sem trecho ou pouco dado: null', () => {
    expect(currentPace(null)).toBeNull();
    expect(currentPace([])).toBeNull();
    expect(currentPace([[[1, 1], [2, 2]]])).toBeNull();
    expect(currentPace([[pt(0, 0), pt(10, 3)]])).toBeNull();
  });
  it('parado ou GPS impossível: null', () => {
    expect(currentPace([[pt(0, 0), pt(3, 30)]])).toBeNull();
    expect(currentPace([[pt(0, 0), pt(300, 10)]])).toBeNull();
  });
});

describe('paceTrend', () => {
  it('compara com o ritmo médio', () => {
    expect(paceTrend(270, 300)).toBe('fast');
    expect(paceTrend(330, 300)).toBe('slow');
    expect(paceTrend(300, 300)).toBe('even');
    expect(paceTrend(null, 300)).toBe('even');
  });
});

describe('goalProjection', () => {
  it('meta em km: quanto falta e a chegada no ritmo médio', () => {
    // 2 km em 10 min (5:00/km), meta de 5 km: faltam 3 km, termina em 25 min
    expect(goalProjection({ km: 5 }, 2000, 600)).toEqual({ kind: 'km', leftM: 3000, etaS: 1500 });
  });
  it('meta em minutos: quanto falta e a distância a mais', () => {
    // 2 km em 10 min, meta de 30 min: faltam 20 min, mais 4 km
    expect(goalProjection({ minutes: 30 }, 2000, 600)).toEqual({ kind: 'min', leftS: 1200, extraM: 4000 });
  });
  it('meta batida: done', () => {
    expect(goalProjection({ km: 5 }, 5000, 1500)).toEqual({ done: true });
    expect(goalProjection({ minutes: 30 }, 4000, 1800)).toEqual({ done: true });
  });
  it('sem meta ou sem dado suficiente: null', () => {
    expect(goalProjection(null, 1000, 300)).toBeNull();
    expect(goalProjection({ type: 'livre' }, 1000, 300)).toBeNull();
    expect(goalProjection({ km: 5 }, 100, 30)).toBeNull();
    expect(goalProjection({ minutes: 30 }, 200, 120)).toBeNull();
  });
});
