import { describe, it, expect } from 'vitest';
import { walkMedals, nextMedals, medalProgressText } from './walkMedalList';
import {
  walkCommunityStatus, walkCommunityDone, walkCommunityProgress, walkCommunityDaysLeft,
  formatWalkCommunityAmount, walkCommunityGoalText,
} from './walkCommunity';
import { autoPauseRun, autoResumeRun, startWalk, isPaused } from './liveWalk';

const walk = (date, over = {}) => ({ id: date + (over.id || ''), walk_date: date, duration_s: 1800, distance_m: 2000, steps: 2500, route: [], ...over });

describe('medalhas do Walk (etapa 4)', () => {
  it('sem caminhadas, nenhuma medalha aberta', () => {
    const list = walkMedals([]);
    expect(list.length).toBeGreaterThan(10);
    expect(list.every(m => !m.unlocked)).toBe(true);
  });

  it('abre as medalhas pelo que foi feito', () => {
    const walks = [
      walk('2027-01-01', { distance_m: 6000, steps: 12000, duration_s: 4000, route: [[[1, 1, 0], [2, 2, 1]]] }),
      walk('2027-01-02', { distance_m: 5000 }),
    ];
    const open = walkMedals(walks).filter(m => m.unlocked).map(m => m.id);
    expect(open).toContain('walks-1');
    expect(open).toContain('km-10'); // 11 km somados
    expect(open).toContain('day-10000');
    expect(open).toContain('long-60');
    expect(open).toContain('route-1');
    expect(open).not.toContain('km-50');
    expect(open).not.toContain('walks-10');
  });

  it('sequência: conta a melhor, não a atual', () => {
    const walks = ['2027-01-01', '2027-01-02', '2027-01-03'].map(d => walk(d, { steps: 9000 }));
    const open = walkMedals(walks).filter(m => m.unlocked).map(m => m.id);
    expect(open).toContain('streak-3');
    expect(open).not.toContain('streak-7');
  });

  it('a próxima medalha de cada família vem pela maior proximidade', () => {
    const next = nextMedals([walk('2027-01-01', { distance_m: 9000 })]);
    expect(next[0]).toMatchObject({ kind: 'km', goal: 10 });
    expect(new Set(next.map(m => m.kind)).size).toBe(next.length);
  });

  it('texto de progresso', () => {
    const m = walkMedals([walk('2027-01-01', { distance_m: 32000 })]).find(x => x.id === 'km-50');
    expect(medalProgressText(m)).toBe('32 de 50 km');
  });
});

describe('desafios da comunidade do Walk (etapa 4)', () => {
  const c = { start: '2027-01-10', end: '2027-01-20', goal: 200000, metric: 'steps', value: 50000 };

  it('situação e dias que faltam', () => {
    expect(walkCommunityStatus(c, '2027-01-09')).toBe('upcoming');
    expect(walkCommunityStatus(c, '2027-01-15')).toBe('running');
    expect(walkCommunityStatus(c, '2027-01-21')).toBe('ended');
    expect(walkCommunityDaysLeft(c, '2027-01-20')).toBe(1);
    expect(walkCommunityDaysLeft(c, '2027-01-25')).toBe(0);
  });

  it('progresso e conclusão', () => {
    expect(walkCommunityProgress(c)).toBeCloseTo(0.25);
    expect(walkCommunityDone(c)).toBe(false);
    expect(walkCommunityDone({ ...c, value: 200000 })).toBe(true);
    expect(walkCommunityProgress({ ...c, value: null })).toBe(0);
  });

  it('textos na unidade do desafio', () => {
    expect(formatWalkCommunityAmount('steps', 120000)).toContain('120');
    expect(formatWalkCommunityAmount('km', 42.54)).toBe('42,5 km');
    expect(formatWalkCommunityAmount('walks', 7.2)).toBe('7');
    expect(walkCommunityGoalText({ metric: 'walks', goal: 20 })).toBe('Meta: 20 caminhadas');
  });
});

describe('pausa automática da caminhada (etapa 4)', () => {
  it('pausa no último movimento e volta sozinha', () => {
    const t0 = 1_000_000;
    const s = startWalk({}, t0);
    const paused = autoPauseRun(s, t0 + 20000, t0 + 30000);
    expect(isPaused(paused)).toBe(true);
    expect(paused.autoPaused).toBe(true);
    const back = autoResumeRun(paused, t0 + 40000);
    expect(isPaused(back)).toBe(false);
    expect(back.autoPaused).toBe(false);
    expect(back.activeMs).toBe(20000); // os segundos parados não entram
  });

  it('pausa manual não é retomada pela automática', () => {
    const s = startWalk({}, 1000);
    expect(autoResumeRun(s, 2000)).toBe(s);
  });
});
