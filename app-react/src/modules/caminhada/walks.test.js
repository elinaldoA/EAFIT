import { describe, it, expect } from 'vitest';
import { mondayOf, weekSummary, manualWalk, formatDuration, WEEKLY_GOAL_MIN } from './walks';

describe('EAFIT Walk · contas', () => {
  it('acha a segunda-feira da semana (domingo fecha a semana)', () => {
    expect(mondayOf('2027-04-07')).toBe('2027-04-05'); // quarta
    expect(mondayOf('2027-04-11')).toBe('2027-04-05'); // domingo
    expect(mondayOf('2027-04-12')).toBe('2027-04-12'); // segunda
  });

  it('soma só a semana de hoje e reparte por dia', () => {
    const walks = [
      { walk_date: '2027-04-05', duration_s: 1800, distance_m: 2500, steps: 3200 },
      { walk_date: '2027-04-07', duration_s: 2700, distance_m: 4000, steps: null },
      { walk_date: '2027-04-04', duration_s: 3600, distance_m: 9000, steps: 9000 }, // semana anterior
    ];
    const w = weekSummary(walks, '2027-04-08');
    expect(w).toMatchObject({ count: 2, minutes: 75, meters: 6500, steps: 3200, goalMin: WEEKLY_GOAL_MIN, pct: 50 });
    expect(w.days).toEqual([30, 0, 45, 0, 0, 0, 0]);
  });

  it('a barra não passa de 100%', () => {
    expect(weekSummary([{ walk_date: '2027-04-05', duration_s: 20000, distance_m: 0 }], '2027-04-05').pct).toBe(100);
  });

  it('valida o formulário', () => {
    expect(manualWalk({ date: '', minutes: 30 }).error).toBeTruthy();
    expect(manualWalk({ date: '2027-04-05', minutes: 0 }).error).toBeTruthy();
    expect(manualWalk({ date: '2027-04-05', minutes: 30, km: '300' }).error).toBeTruthy();
    const ok = manualWalk({ date: '2027-04-05', minutes: '45', km: '3,5', steps: '4500', notes: ' parque ' }, () => 0.5);
    expect(ok.walk).toMatchObject({ walk_date: '2027-04-05', duration_s: 2700, distance_m: 3500, steps: 4500, notes: 'parque' });
    expect(ok.walk.client_id).toMatch(/^w/);
  });

  it('formata a duração', () => {
    expect(formatDuration(1800)).toBe('30 min');
    expect(formatDuration(3900)).toBe('1h05');
  });
});
