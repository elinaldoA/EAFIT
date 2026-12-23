import { describe, it, expect } from 'vitest';
import { suggestedRunDays, goalChoices, goalProfileFields, hasGoalStep } from './onboardingGoals';

describe('onboardingGoals', () => {
  it('só Corrida e Caminhada têm o passo de objetivo', () => {
    expect(hasGoalStep('corrida')).toBe(true);
    expect(hasGoalStep('caminhada')).toBe(true);
    expect(hasGoalStep('musculacao')).toBe(false);
  });

  it('o nível sugere os dias de corrida por semana (os que o programa já monta)', () => {
    expect(suggestedRunDays('iniciante')).toBe(3);
    expect(suggestedRunDays('intermediario')).toBe(4);
    expect(suggestedRunDays('avancado')).toBe(5);
    expect(suggestedRunDays('')).toBeNull();
  });

  it('iniciante não vê meia nem maratona', () => {
    expect(goalChoices('iniciante')).toEqual(['5k', '10k', 'livre']);
    expect(goalChoices('avancado')).toContain('maratona');
  });

  it('corrida: dias escolhidos > sugestão do nível; objetivo grava programa na segunda-feira da semana', () => {
    expect(goalProfileFields({ esporte: 'corrida', nivel: 'avancado', runGoal: '10k', days: '', today: '2026-12-23' }))
      .toEqual({ weeklyGoal: '5', runWeeklyRuns: 5, runGoal: '10k', runNivel: 'avancado', runStart: '2026-12-21' });
    expect(goalProfileFields({ esporte: 'corrida', nivel: 'avancado', runGoal: '', days: '2', today: '2026-12-23' }))
      .toEqual({ weeklyGoal: '2', runWeeklyRuns: 2 });
  });

  it('caminhada: só os dias; sem nível não inventa meta', () => {
    expect(goalProfileFields({ esporte: 'caminhada', nivel: 'avancado', runGoal: '5k', days: '', today: '2026-12-23' })).toEqual({});
    expect(goalProfileFields({ esporte: 'caminhada', nivel: 'iniciante', runGoal: '', days: '4', today: '2026-12-23' })).toEqual({ weeklyGoal: '4' });
  });

  it('valores inválidos são ignorados', () => {
    expect(goalProfileFields({ esporte: 'caminhada', nivel: '', runGoal: '', days: '9', today: '2026-12-23' })).toEqual({});
  });
});
