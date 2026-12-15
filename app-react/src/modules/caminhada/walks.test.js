// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import {
  mondayOf, addDays, weekSummary, manualWalk, formatDuration, walkSteps, dayMet, walkStreak, bestStreak,
  weekTrail, evolution, readStepGoal, writeStepGoal, WEEKLY_GOAL_MIN, DEFAULT_STEP_GOAL,
} from './walks';

const w = (walk_date, min, steps = null, distance_m = 0) => ({ walk_date, duration_s: min * 60, distance_m, steps });

beforeEach(() => localStorage.clear());

describe('EAFIT Walk · datas', () => {
  it('acha a segunda-feira da semana (domingo fecha a semana)', () => {
    expect(mondayOf('2027-04-07')).toBe('2027-04-05'); // quarta
    expect(mondayOf('2027-04-11')).toBe('2027-04-05'); // domingo
    expect(mondayOf('2027-04-12')).toBe('2027-04-12'); // segunda
  });
  it('soma dias atravessando o mês', () => {
    expect(addDays('2027-03-30', 3)).toBe('2027-04-02');
    expect(addDays('2027-04-02', -3)).toBe('2027-03-30');
  });
});

describe('EAFIT Walk · passos e meta do dia', () => {
  it('usa os passos informados; sem eles, estima pela distância', () => {
    expect(walkSteps(w('2027-04-05', 30, 4000))).toBe(4000);
    expect(walkSteps(w('2027-04-05', 30, null, 3000))).toBe(4000);
    expect(walkSteps(w('2027-04-05', 30, 0, 3000))).toBe(0);
  });
  it('o dia fecha com a meta de passos ou com 30 minutos', () => {
    expect(dayMet({ min: 10, steps: 8000 }, 8000)).toBe(true);
    expect(dayMet({ min: 30, steps: 100 }, 8000)).toBe(true);
    expect(dayMet({ min: 29, steps: 7999 }, 8000)).toBe(false);
    expect(dayMet(undefined)).toBe(false);
  });
  it('guarda a meta no aparelho e rejeita valores absurdos', () => {
    expect(readStepGoal()).toBe(DEFAULT_STEP_GOAL);
    expect(writeStepGoal('10000')).toBe(true);
    expect(readStepGoal()).toBe(10000);
    expect(writeStepGoal(50)).toBe(false);
    expect(readStepGoal()).toBe(10000);
  });
});

describe('EAFIT Walk · sequência', () => {
  const walks = [w('2027-04-08', 40), w('2027-04-07', 35), w('2027-04-06', 30), w('2027-04-03', 60), w('2027-04-02', 60)];
  it('conta de hoje para trás', () => {
    expect(walkStreak(walks, '2027-04-08')).toBe(3);
  });
  it('hoje em aberto não quebra: conta a partir de ontem', () => {
    expect(walkStreak(walks, '2027-04-09')).toBe(3);
  });
  it('um dia perdido zera', () => {
    expect(walkStreak(walks, '2027-04-10')).toBe(0);
  });
  it('maior sequência de todas', () => {
    expect(bestStreak(walks)).toBe(3);
    expect(bestStreak([])).toBe(0);
  });
});

describe('EAFIT Walk · semana', () => {
  const walks = [w('2027-04-05', 30, 3200, 2500), w('2027-04-07', 45, null, 4000), w('2027-04-04', 60, 9000, 9000)];
  it('trilha da semana: feito, perdido, hoje e futuro', () => {
    const trail = weekTrail(walks, '2027-04-08');
    expect(trail.map(d => d.state)).toEqual(['done', 'missed', 'done', 'today', 'future', 'future', 'future']);
  });
  it('soma só a semana de hoje e reparte por dia', () => {
    const s = weekSummary(walks, '2027-04-08');
    expect(s).toMatchObject({ count: 2, minutes: 75, meters: 6500, steps: 3200 + Math.round(4000 / 0.75), goalMin: WEEKLY_GOAL_MIN, pct: 50 });
    expect(s.days).toEqual([30, 0, 45, 0, 0, 0, 0]);
  });
  it('a barra não passa de 100%', () => {
    expect(weekSummary([w('2027-04-05', 400)], '2027-04-05').pct).toBe(100);
  });
});

describe('EAFIT Walk · evolução', () => {
  it('média de 28 dias, 4 semanas, variação e melhor dia', () => {
    const today = '2027-04-30';
    const walks = [w('2027-04-29', 30, 28000), w('2027-04-05', 30, 14000), w('2027-03-20', 30, 14000)];
    const e = evolution(walks, today);
    expect(e.avg).toBe(1500); // 42.000 em 28 dias
    expect(e.weeks).toEqual([2000, 0, 0, 4000]);
    expect(e.deltaPct).toBe(200); // 14.000 / 28 = 500 antes
    expect(e.bestWeekday).toBe(3); // 29/04/2027 é quinta
  });
  it('sem caminhadas não há melhor dia nem variação', () => {
    expect(evolution([], '2027-04-30')).toMatchObject({ avg: 0, deltaPct: null, bestWeekday: null });
  });
});

describe('EAFIT Walk · formulário', () => {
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
