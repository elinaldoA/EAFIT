import { describe, it, expect } from 'vitest';
import { VIDEO, progressAt, timedRoute, locate, clocks, videoMarks, planVideo } from './runVideoData';

const run = {
  distance_m: 3500,
  duration_s: 1050,
  splits: [320, 280, 300],
  km_elev: [[2, 1], [3, 2], [40, 5]],
  route: [[[-2358000, -4665000, 60], [-2358300, -4665300, 400], [-2358600, -4665600, 990]]],
};

describe('progressAt', () => {
  it('anda pelo ritmo de cada km', () => {
    expect(progressAt(run, 160)).toEqual({ km: 0.5, pace: 320 });
    expect(progressAt(run, 460)).toEqual({ km: 1.5, pace: 280 });
  });
  it('cobre o trecho depois do último km completo e para no total', () => {
    expect(progressAt(run, 975).km).toBeCloseTo(3.25);
    expect(progressAt(run, 5000).km).toBeCloseTo(3.5);
  });
  it('sem tempos por km usa a média', () => {
    expect(progressAt({ ...run, splits: [] }, 525)).toEqual({ km: 1.75, pace: 300 });
  });
});

describe('timedRoute', () => {
  it('mantém o horário dos pontos quando existe', () => {
    expect(timedRoute(run)).toEqual(run.route);
  });
  it('dá horário proporcional à distância ao percurso antigo', () => {
    const segs = timedRoute({ ...run, route: [[[0, 0], [0, 100], [0, 400]]] });
    expect(segs[0].map(p => Math.round(p[2]))).toEqual([0, 263, 1050]);
  });
  it('sem percurso devolve vazio', () => {
    expect(timedRoute({ ...run, route: [] })).toEqual([]);
  });
});

describe('locate', () => {
  const segs = [[[0, 0, 10], [0, 100, 20]], [[0, 500, 40], [0, 600, 50]]];
  it('interpola dentro do trecho', () => {
    expect(locate(segs, 15)).toEqual({ s: 0, i: 1, p: [0, 50] });
    expect(locate(segs, 45)).toEqual({ s: 1, i: 1, p: [0, 550] });
  });
  it('entre dois trechos fica no fim do anterior, sem atravessar o pedaço escondido', () => {
    expect(locate(segs, 30)).toEqual({ s: 0, i: 2, p: [0, 100] });
  });
  it('fora do percurso fica nas pontas', () => {
    expect(locate(segs, 0).p).toEqual([0, 0]);
    expect(locate(segs, 99).p).toEqual([0, 600]);
  });
});

describe('clocks', () => {
  it('o ponto anda só no percurso salvo e os números contam a corrida inteira', () => {
    expect(clocks(run.route, run, VIDEO.RUN0)).toEqual({ u: 0, routeSec: 60, runSec: 0 });
    expect(clocks(run.route, run, VIDEO.RUN1)).toEqual({ u: 1, routeSec: 990, runSec: 1050 });
  });
});

describe('videoMarks', () => {
  it('marca os km visíveis, com o mais rápido e a subida', () => {
    const marks = videoMarks(run.route, run);
    expect(marks.map(m => m.text)).toEqual(['Km 1', '⚡ Km 2 · mais rápido', '⛰️ Km 3 · subida']);
    expect(marks[1].hot).toBe(true);
    expect(marks[0].at).toBeLessThan(marks[1].at);
  });
  it('sem tempos por km não marca nada', () => {
    expect(videoMarks(run.route, { ...run, splits: [] })).toEqual([]);
  });
});

describe('planVideo', () => {
  const loop = d => [Array.from({ length: 200 }, (_, i) => {
    const a = i / 199 * Math.PI * 2;
    return [Math.round(-2358000 + d * Math.sin(a)), Math.round(-4665000 + d * Math.cos(a)), i * 10];
  })];
  it.each([[150], [700], [6000], [40000]])('limita os blocos do mapa (raio %i)', d => {
    const r = { ...run, duration_s: 1990, route: loop(d) };
    const plan = planVideo(r.route, r);
    expect(plan.tiles.length).toBeGreaterThan(0);
    expect(plan.tiles.length).toBeLessThanOrEqual(160);
  });
  it('corrida longa usa um mapa mais aberto que a curta', () => {
    const short = { ...run, duration_s: 1990, route: loop(500) };
    const long = { ...run, duration_s: 1990, route: loop(40000) };
    expect(planVideo(long.route, long).z).toBeLessThan(planVideo(short.route, short).z);
  });
});

describe('caminhada no vídeo', () => {
  const walk = { distance_m: 3000, duration_s: 2400, route: [[[-2358000, -4665000, 300], [-2358400, -4665000, 1200], [-2358800, -4665000, 2100]]] };
  const segs = timedRoute(walk);

  it('sem tempos por km não desenha marcas', () => {
    expect(videoMarks(segs, walk)).toEqual([]);
  });

  it('a distância anda junto com o tempo e fecha no total', () => {
    expect(progressAt(walk, 1200).km).toBeCloseTo(1.5);
    expect(progressAt(walk, clocks(segs, walk, VIDEO.END).runSec).km).toBeCloseTo(3);
  });
});
