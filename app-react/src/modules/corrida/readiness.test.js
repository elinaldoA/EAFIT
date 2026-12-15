import { describe, it, expect } from 'vitest';
import { readiness, remainingRecovery } from './readiness';

const run = (date, min = 40, effort = 5) => ({ run_date: date, duration_s: min * 60, distance_m: min * 160, effort });
const TODAY = '2026-12-15';

describe('readiness', () => {
  it('sem histórico: null', () => {
    expect(readiness([], TODAY)).toBeNull();
  });
  it('treinando em dia, sem corrida recente: pronto', () => {
    // 3 corridas por semana nas últimas 5 semanas, nenhuma nos 3 dias antes de hoje
    const runs = ['2026-11-10', '2026-11-12', '2026-11-15', '2026-11-17', '2026-11-19', '2026-11-22', '2026-11-24', '2026-11-26', '2026-11-29', '2026-12-01', '2026-12-03', '2026-12-06', '2026-12-08', '2026-12-10'].map(d => run(d));
    const r = readiness(runs, TODAY);
    expect(['normal', 'forte']).toContain(r.level);
    expect(r.remaining).toBe(0);
  });
  it('corrida forte ontem: pede treino leve e avisa troca de intervalado', () => {
    const runs = [run('2026-11-20'), run('2026-12-14', 90, 9)];
    const r = readiness(runs, TODAY, { type: 'intervalado' });
    expect(r.remaining).toBeGreaterThan(0);
    expect(['leve', 'descanso']).toContain(r.level);
    expect(r.swap).toBe(true);
  });
  it('treino leve do programa não gera aviso de troca', () => {
    const runs = [run('2026-11-20'), run('2026-12-14', 90, 9)];
    expect(readiness(runs, TODAY, { type: 'leve' }).swap).toBe(false);
  });
  it('marca quando já correu hoje', () => {
    expect(readiness([run('2026-11-20'), run(TODAY)], TODAY).ranToday).toBe(true);
  });
});

describe('remainingRecovery', () => {
  it('desconta os dias passados e ignora hoje e corridas antigas', () => {
    const hard = run('2026-12-14', 90, 9);
    const left = remainingRecovery([hard], TODAY);
    expect(left).toBeGreaterThan(0);
    expect(left).toBeLessThanOrEqual(48);
    expect(remainingRecovery([run('2026-12-10', 90, 9)], TODAY)).toBe(0);
    expect(remainingRecovery([run(TODAY, 90, 9)], TODAY)).toBe(0);
  });
});
