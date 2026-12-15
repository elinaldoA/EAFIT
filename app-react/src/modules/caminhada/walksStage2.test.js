// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { walkStreak, bestStreak, weekTrail } from './walks';
import { monthlyWalkChallenges, walkChallengeProgress } from './walkChallenges';
import {
  startWalk, finishWalk, getLiveWalk, setLiveWalk, updateLiveWalk, resetLiveWalkCache, isWalkActive, liveSteps,
  pauseRun, resumeRun, setDistance, addSteps,
} from './liveWalk';

const w = (walk_date, min, steps = null, distance_m = 0) => ({ walk_date, duration_s: min * 60, distance_m, steps });

beforeEach(() => { localStorage.clear(); resetLiveWalkCache(); });

describe('EAFIT Walk · modo pausa na sequência', () => {
  const walks = [w('2027-04-05', 40), w('2027-04-06', 40), w('2027-04-09', 40), w('2027-04-10', 40)];
  it('sem pausa, o buraco quebra a sequência', () => {
    expect(walkStreak(walks, '2027-04-10')).toBe(2);
    expect(bestStreak(walks)).toBe(2);
  });
  it('dias pausados emendam a sequência sem contar', () => {
    const paused = new Set(['2027-04-07', '2027-04-08']);
    expect(walkStreak(walks, '2027-04-10', 8000, paused)).toBe(4);
    expect(bestStreak(walks, 8000, paused)).toBe(4);
  });
  it('pausa em hoje ainda aberto não quebra', () => {
    expect(walkStreak([w('2027-04-09', 40)], '2027-04-10', 8000, new Set(['2027-04-10']))).toBe(1);
  });
  it('marca o dia pausado na trilha da semana', () => {
    const trail = weekTrail([w('2027-04-05', 40)], '2027-04-09', 8000, new Set(['2027-04-07']));
    expect(trail[2].state).toBe('paused');
    expect(trail[1].state).toBe('missed');
  });
});

describe('EAFIT Walk · desafios do mês', () => {
  it('calcula passos, dias, a caminhada mais longa e a semana', () => {
    const walks = [w('2027-04-05', 50, 9000), w('2027-04-06', 20, 3000), w('2027-03-30', 100, 20000)];
    const list = Object.fromEntries(monthlyWalkChallenges(walks, '2027-04-08', 8000).map(c => [c.kind, c]));
    expect(list.steps.value).toBe(12000);
    expect(list.days.value).toBe(1);
    expect(list.long.value).toBe(50);
    expect(list.long.tierDone).toBe(1);
    expect(list.week.value).toBe(1);
    expect(walkChallengeProgress(list.steps)).toBeCloseTo(0.12);
  });
  it('sem caminhadas, tudo zerado e nenhum concluído', () => {
    const list = monthlyWalkChallenges([], '2027-04-08');
    expect(list.every(c => c.value === 0 && !c.done)).toBe(true);
  });
});

describe('EAFIT Walk · caminhada ao vivo', () => {
  it('guarda no aparelho e volta depois de recarregar', () => {
    const s = startWalk({}, Date.now());
    setLiveWalk(s);
    resetLiveWalkCache();
    expect(getLiveWalk().id).toBe(s.id);
    expect(isWalkActive()).toBe(true);
    updateLiveWalk(x => pauseRun(x));
    expect(isWalkActive()).toBe(false);
  });
  it('ignora caminhada velha demais e corrida em andamento', () => {
    setLiveWalk({ ...startWalk({}, Date.now()), updatedAt: Date.now() - 25 * 3600 * 1000 });
    resetLiveWalkCache();
    expect(getLiveWalk()).toBeNull();
    localStorage.setItem('eafit_live_walk', JSON.stringify({ id: 'x', startedAt: Date.now(), updatedAt: Date.now() }));
    resetLiveWalkCache();
    expect(getLiveWalk()).toBeNull();
  });
  it('soma distância e passos, e monta a linha para salvar', () => {
    const t0 = new Date(2027, 3, 8, 10, 0, 0).getTime();
    let s = startWalk({}, t0);
    s = setDistance(s, 1500, t0 + 20 * 60000);
    s = addSteps(s, 1800, 60000);
    const row = finishWalk(pauseRun(s, t0 + 30 * 60000), { now: t0 + 31 * 60000, notes: ' parque ' });
    expect(row).toMatchObject({ walk_date: '2027-04-08', duration_s: 1800, distance_m: 1500, steps: 1800, notes: 'parque', source: 'ao_vivo', visibility: 'amigos' });
  });
  it('sem contador, os passos ficam nulos e a tela estima pela distância', () => {
    let s = startWalk({}, 0);
    s = setDistance(s, 1500, 600000);
    expect(liveSteps(s)).toBe(2000);
    expect(finishWalk(pauseRun(s, 900000), { now: 900000 }).steps).toBeNull();
  });
  it('distância corrigida à mão vale e privado sai do ranking', () => {
    const s = startWalk({}, 0);
    const row = finishWalk(resumeRun(pauseRun(s, 60000), 60000), { now: 120000, meters: 3000, steps: 4000, visibility: 'privado' });
    expect(row).toMatchObject({ distance_m: 3000, steps: 4000, visibility: 'privado' });
  });
});

describe('percurso (etapa 3)', () => {
  const pts = Array.from({ length: 60 }, (_, i) => [-2355000 + i * 40, -4663000]);
  it('finishWalk grava o percurso sem os 200 m das pontas', () => {
    const s = { ...startWalk({}, Date.now()), route: [pts], meters: 2400 };
    const row = finishWalk(s, { now: Date.now() + 60000 });
    const n = row.route.flat().length;
    expect(n).toBeGreaterThan(0);
    expect(n).toBeLessThan(pts.length);
  });
  it('sem percurso grava lista vazia', () => {
    expect(finishWalk(startWalk({}, Date.now()), { now: Date.now() + 1000 }).route).toEqual([]);
  });
});
