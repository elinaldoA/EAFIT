import { describe, it, expect, vi } from 'vitest';

vi.mock('./supabase', () => ({ db: {} }));

import { isValidTarget, validateStart, progress, fmtHM, phaseText, summarizeFasts, toLocalInput, fromLocalInput } from './fasting';

const H = 3600000;
const NOW = Date.UTC(2027, 2, 17, 12, 0, 0);

describe('isValidTarget', () => {
  it('aceita 8 a 48 inteiros', () => {
    expect(isValidTarget(16)).toBe(true);
    expect(isValidTarget(7)).toBe(false);
    expect(isValidTarget(49)).toBe(false);
    expect(isValidTarget(16.5)).toBe(false);
    expect(isValidTarget(NaN)).toBe(false);
  });
});

describe('validateStart', () => {
  it('aceita o passado recente', () => {
    expect(validateStart(NOW - 5 * H, NOW).ok).toBe(true);
  });
  it('recusa futuro, passado distante e lixo', () => {
    expect(validateStart(NOW + 2 * H, NOW).ok).toBe(false);
    expect(validateStart(NOW - 73 * H, NOW).ok).toBe(false);
    expect(validateStart(NaN, NOW).ok).toBe(false);
  });
});

describe('progress', () => {
  it('em andamento', () => {
    const p = progress({ start: NOW - 8 * H, end: null, target: 16 }, NOW);
    expect(p.pct).toBe(50);
    expect(p.remainingMs).toBe(8 * H);
    expect(p.reached).toBe(false);
    expect(p.goalAt).toBe(NOW + 8 * H);
  });
  it('meta batida limita em 100%', () => {
    const p = progress({ start: NOW - 20 * H, end: null, target: 16 }, NOW);
    expect(p.pct).toBe(100);
    expect(p.remainingMs).toBe(0);
    expect(p.reached).toBe(true);
  });
  it('terminado usa o fim, não o agora', () => {
    const p = progress({ start: NOW - 30 * H, end: NOW - 20 * H, target: 16 }, NOW);
    expect(p.elapsedMs).toBe(10 * H);
    expect(p.reached).toBe(false);
  });
});

describe('fmtHM', () => {
  it('formata', () => {
    expect(fmtHM(90 * 60000)).toBe('1h30');
    expect(fmtHM(H)).toBe('1h');
    expect(fmtHM(30 * 60000)).toBe('30min');
    expect(fmtHM(-5)).toBe('0min');
  });
});

describe('phaseText', () => {
  it('muda com o tempo e com a meta', () => {
    expect(phaseText(2 * H, false)).toMatch(/Começo/);
    expect(phaseText(8 * H, false)).toMatch(/em andamento/);
    expect(phaseText(14 * H, false)).toMatch(/longo/);
    expect(phaseText(16 * H, true)).toMatch(/Meta batida/);
  });
});

describe('summarizeFasts', () => {
  const fasts = [
    { id: 'a', start: NOW - 20 * H, end: NOW - 2 * H, target: 16 }, // 18h, bateu
    { id: 'b', start: NOW - 50 * H, end: NOW - 40 * H, target: 16 }, // 10h, não bateu
    { id: 'c', start: NOW - 5 * H, end: null, target: 16 }, // em andamento: fora
    { id: 'd', start: NOW - 90 * 24 * H, end: NOW - 89 * 24 * H, target: 16 }, // fora da janela
  ];
  it('conta só os terminados dentro da janela', () => {
    const s = summarizeFasts(fasts, NOW, 30);
    expect(s.count).toBe(2);
    expect(s.reached).toBe(1);
    expect(s.rate).toBe(50);
    expect(s.avgMs).toBe(14 * H);
    expect(s.longestMs).toBe(18 * H);
  });
  it('vazio', () => {
    expect(summarizeFasts([], NOW).count).toBe(0);
    expect(summarizeFasts([], NOW).rate).toBeNull();
  });
});

describe('datetime-local', () => {
  it('ida e volta', () => {
    const ms = new Date(2027, 2, 17, 21, 5).getTime();
    expect(toLocalInput(ms)).toBe('2027-03-17T21:05');
    expect(fromLocalInput('2027-03-17T21:05')).toBe(ms);
    expect(fromLocalInput('')).toBeNaN();
  });
});
