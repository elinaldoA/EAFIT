import { describe, it, expect } from 'vitest';
import { intensityMix, recoveryHours } from './runIntensity';
import { racePredictions } from './runReadings';

const TODAY = '2026-11-30';
const run = (date, min, extra = {}) => ({ run_date: date, duration_s: min * 60, distance_m: min * 150, ...extra });

describe('distribuição de intensidade', () => {
  it('pouca história não opina', () => {
    expect(intensityMix([run('2026-11-20', 30, { effort: 3 })], TODAY)).toBeNull();
  });
  it('80% leve é bom', () => {
    const runs = [
      run('2026-11-02', 40, { effort: 3 }), run('2026-11-09', 40, { effort: 3 }),
      run('2026-11-16', 40, { effort: 3 }), run('2026-11-23', 40, { effort: 3 }), run('2026-11-25', 20, { effort: 8 }),
    ];
    const m = intensityMix(runs, TODAY);
    expect(m.easyPct).toBe(86); // 02/11 já saiu da janela de 28 dias: 120 min leves de 140
    expect(m.level).toBe('bom');
  });
  it('tudo moderado cai na zona cinzenta', () => {
    const runs = ['2026-11-10', '2026-11-14', '2026-11-18', '2026-11-22'].map(d => run(d, 35, { effort: 6 }));
    expect(intensityMix(runs, TODAY)).toMatchObject({ easyPct: 0, level: 'cinza' });
  });
  it('usa as zonas de frequência cardíaca quando existem', () => {
    const hr = { z: [600, 1200, 300, 0, 0] };
    const runs = ['2026-11-10', '2026-11-14', '2026-11-18'].map(d => run(d, 35, { hr }));
    expect(intensityMix(runs, TODAY).easyPct).toBe(86);
  });
  it('ignora corridas com mais de 28 dias', () => {
    const runs = ['2026-09-10', '2026-09-14', '2026-09-18'].map(d => run(d, 40, { effort: 3 }));
    expect(intensityMix(runs, TODAY)).toBeNull();
  });
});

describe('recuperação', () => {
  it('cresce com o esforço', () => {
    expect([0, 30, 80, 150, 300].map(recoveryHours)).toEqual([0, 12, 24, 48, 72]);
  });
});

describe('maratona mais realista', () => {
  it('prevê maratona mais lenta que o Riegel de 1,06', () => {
    const base = [{ run_date: '2026-11-20', distance_m: 20000, duration_s: 6000, splits: [] }];
    const marathon = racePredictions(base, TODAY).find(p => p.key === '42k');
    // Base de 20 km em 1:40.
    expect(marathon.seconds).toBeGreaterThan(Math.round(6000 * (42195 / 20000) ** 1.06));
  });
});
