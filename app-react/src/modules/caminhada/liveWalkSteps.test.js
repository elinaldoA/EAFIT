import { describe, it, expect } from 'vitest';
import { startWalk, finishWalk, liveSteps, addSteps, addSensorSteps, pauseRun, resumeRun, setDistance } from './liveWalk';

const t0 = Date.parse('2026-12-16T18:30:00-03:00');
const END = t0 + 1746 * 1000;
const walked = steps => addSteps(setDistance(startWalk({}, t0), 2701, END), steps, 120000);

describe('passos com o acelerômetro parado na tela apagada', () => {
  it('caminhada real de 2,70 km com 190 passos contados usa a estimativa pela distância', () => {
    const s = walked(190);
    expect(liveSteps(s)).toBe(3601);
    expect(finishWalk(pauseRun(s, END), { now: END }).steps).toBeNull();
  });

  it('contagem coerente com a distância é mantida', () => {
    expect(liveSteps(walked(3420))).toBe(3420);
  });

  it('passos digitados pela pessoa valem sempre', () => {
    expect(finishWalk(pauseRun(walked(190), END), { now: END, steps: 500 }).steps).toBe(500);
  });
});

describe('sensor de passos do Android', () => {
  const read = (s, first, total) => addSensorSteps(s, { first, total }, s.segmentStart);

  it('conta a diferença do contador acumulado, inclusive o que passou com o app suspenso', () => {
    let s = read(startWalk({}, t0), 50000, 50010);
    expect(s.steps).toBe(10);
    s = read(s, 50000, 53420);
    expect(s.steps).toBe(3420);
  });

  it('substitui o que o acelerômetro tinha contado e o acelerômetro deixa de somar', () => {
    let s = read(addSteps(startWalk({}, t0), 40, 30000), 50000, 50100);
    expect(s.steps).toBe(100);
    expect(addSteps(s, 25, 5000).steps).toBe(100);
  });

  it('passos dados durante a pausa não entram', () => {
    let s = read(startWalk({}, t0), 50000, 51000);
    s = resumeRun(pauseRun(s, t0 + 600000), t0 + 900000);
    s = read(s, 50000, 51800);
    expect(s.steps).toBe(1000);
    s = read(s, 50000, 52000);
    expect(s.steps).toBe(1200);
  });

  it('leitura final logo depois de pausar entra; leitura atrasada de um trecho antigo, não', () => {
    const a = read(startWalk({}, t0), 50000, 51000);
    const paused = pauseRun(a, t0 + 600000);
    expect(addSensorSteps(paused, { first: 50000, total: 51040 }, a.segmentStart).steps).toBe(1040);
    const resumed = resumeRun(paused, t0 + 900000);
    expect(addSensorSteps(resumed, { first: 50000, total: 59999 }, a.segmentStart)).toBe(resumed);
  });

  it('sem leitura não muda nada; celular reiniciado não desconta', () => {
    const s0 = startWalk({}, t0);
    expect(addSensorSteps(s0, {}, s0.segmentStart)).toBe(s0);
    let s = read(read(s0, 50000, 51000), 50000, 30);
    expect(s.steps).toBe(1000);
    expect(read(s, 50000, 130).steps).toBe(1100);
  });

  it('contagem do hardware vale mesmo com passada longa', () => {
    let s = read(startWalk({}, t0), 0, 2500);
    s = setDistance(s, 2701, END);
    expect(liveSteps(s)).toBe(2500);
  });
});
