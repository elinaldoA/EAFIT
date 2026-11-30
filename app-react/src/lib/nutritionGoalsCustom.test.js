// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import {
  computeNutritionGoals, effectiveNutritionGoals, cleanGoalOverride, readGoalOverride,
  trainingKcalBonus, withTrainingBonus, saveWorkoutKcal, readWorkoutKcal,
} from './nutritionGoals';

const profile = { sexo: 'M', idade: '30', peso: '80', altura: '180', meta: 'saude', weeklyGoal: 4 };

beforeEach(() => localStorage.clear());

describe('cleanGoalOverride', () => {
  it('campo vazio vira "usar o calculado" e vírgula decimal é aceita', () => {
    expect(cleanGoalOverride({ kcal: '2400', protein: '', carbs: '', fat: '70,4' })).toEqual({ value: { kcal: 2400, fat: 70 } });
    expect(cleanGoalOverride({})).toEqual({ value: null });
    expect(cleanGoalOverride({ kcal: '  ' })).toEqual({ value: null });
  });
  it('recusa texto e valores fora dos limites, dizendo qual campo', () => {
    expect(cleanGoalOverride({ kcal: 'muito' })).toEqual({ error: 'kcal' });
    expect(cleanGoalOverride({ kcal: '100' })).toEqual({ error: 'kcal' });
    expect(cleanGoalOverride({ kcal: '2400', protein: '900' })).toEqual({ error: 'protein' });
    expect(cleanGoalOverride({ fat: '2' })).toEqual({ error: 'fat' });
  });
});

describe('readGoalOverride', () => {
  it('lê da conta e descarta o que vier torto', () => {
    expect(readGoalOverride({ nutritionGoalOverride: { kcal: 2400, protein: 'x', carbs: 99999 } })).toEqual({ kcal: 2400 });
    expect(readGoalOverride({})).toBeNull();
    expect(readGoalOverride(null)).toBeNull();
    expect(readGoalOverride({ nutritionGoalOverride: 'oi' })).toBeNull();
  });
});

describe('effectiveNutritionGoals', () => {
  const calc = computeNutritionGoals(profile);
  it('sem meta própria é a fórmula', () => {
    expect(effectiveNutritionGoals(profile, null)).toEqual(calc);
  });
  it('proteína própria muda só a proteína e os carboidratos que sobram', () => {
    const g = effectiveNutritionGoals(profile, { protein: 150 });
    expect(g).toMatchObject({ kcal: calc.kcal, protein: 150, fat: calc.fat, custom: true });
    expect(Math.abs(g.protein * 4 + g.carbs * 4 + g.fat * 9 - g.kcal)).toBeLessThan(10);
  });
  it('calorias próprias refazem fibra, açúcar e gordura saturada', () => {
    const g = effectiveNutritionGoals(profile, { kcal: 2000 });
    expect(g.kcal).toBe(2000);
    expect(g.fiber).toBe(28);
    expect(g.sugar).toBe(50);
    expect(g.sodium).toBe(2000);
  });
  it('todos os campos próprios valem como estão', () => {
    expect(effectiveNutritionGoals(profile, { kcal: 2500, protein: 180, carbs: 250, fat: 80 })).toMatchObject({ kcal: 2500, protein: 180, carbs: 250, fat: 80 });
  });
  it('sem o corpo preenchido, só há meta se as calorias foram definidas', () => {
    expect(effectiveNutritionGoals({}, { protein: 150 })).toBeNull();
    const g = effectiveNutritionGoals({}, { kcal: 2200 });
    expect(g).toMatchObject({ kcal: 2200, custom: true });
    expect(g.protein).toBeGreaterThan(0);
  });
});

describe('treino de hoje', () => {
  it('metade das calorias queimadas, em dezenas e com teto', () => {
    expect(trainingKcalBonus(300)).toBe(150);
    expect(trainingKcalBonus(333)).toBe(170);
    expect(trainingKcalBonus(5000)).toBe(600);
    expect(trainingKcalBonus(0)).toBe(0);
    expect(trainingKcalBonus(undefined)).toBe(0);
  });
  it('soma às calorias e aos carboidratos, sem mexer na proteína', () => {
    const goals = { kcal: 2400, protein: 160, carbs: 250, fat: 70, fiber: 34 };
    expect(withTrainingBonus(goals, 150)).toEqual({ ...goals, kcal: 2550, carbs: 288, bonus: 150 });
    expect(withTrainingBonus(goals, 0)).toBe(goals);
    expect(withTrainingBonus(null, 150)).toBeNull();
  });
  it('guarda as calorias do treino por dia no aparelho', () => {
    saveWorkoutKcal('2026-11-30', 321.4);
    expect(readWorkoutKcal('2026-11-30')).toBe(321);
    expect(readWorkoutKcal('2026-12-01')).toBe(0);
    saveWorkoutKcal('2026-12-01', 0);
    expect(readWorkoutKcal('2026-12-01')).toBe(0);
  });
});
