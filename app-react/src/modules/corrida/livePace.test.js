import { describe, it, expect } from 'vitest';
import { currentPace, paceTrend } from './livePace';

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
