import { describe, it, expect } from 'vitest';
import { planToText, exerciseLine } from './planShare';
import { parseWorkoutPlanText, planDaysFromTreinos, parsePlanLine } from './workoutPlanImport';

const days = [
  { dia: 'Quarta', foco: 'Pernas', exercicios: [{ nome: 'Agachamento Livre', series: '5', reps: '5', descanso: '3min', tecnica: 'Profundo' }], pos: [] },
  {
    dia: 'Segunda', foco: 'Peito / Tríceps',
    exercicios: [
      { nome: 'Supino Reto com Barra', series: '4', reps: '8-10', descanso: '90s', tecnica: 'Carga alta, técnica travada' },
      { nome: 'Tríceps Testa', series: '3', reps: '12', descanso: '', tecnica: '' },
    ],
    pos: [{ nome: '🔷 Prancha com Peso', series: '3', reps: '45s', descanso: '45s', tecnica: '' }, { nome: '🏃 Cardio — Esteira', series: '-', reps: '20min', descanso: '-', tecnica: '' }],
  },
  { dia: 'Domingo', foco: 'Descanso', exercicios: [{ nome: 'Sem treino', series: '-', reps: '-', descanso: '-', tecnica: '' }], pos: [] },
];

describe('planToText', () => {
  it('dias na ordem da semana, sem os de descanso e sem itens sem séries', () => {
    const text = planToText(days, 'Meu ABC');
    expect(text.startsWith('📋 Meu ABC — EAFIT')).toBe(true);
    expect(text.indexOf('Segunda')).toBeLessThan(text.indexOf('Quarta'));
    expect(text).not.toContain('Domingo');
    expect(text).not.toContain('Cardio');
    expect(text).toContain('Supino Reto com Barra 4x8-10 · desc 90s · Carga alta, técnica travada');
  });

  it('sem exercícios devolve null', () => {
    expect(planToText([days[2]])).toBeNull();
    expect(planToText([])).toBeNull();
  });

  it('descanso vazio não gera "desc"', () => {
    expect(exerciseLine({ nome: 'Tríceps Testa', series: '3', reps: '12', descanso: '', tecnica: '' })).toBe('Tríceps Testa 3x12');
  });
});

describe('o texto volta a ser plano (ida e volta)', () => {
  const back = planDaysFromTreinos(parseWorkoutPlanText(planToText(days, 'Meu ABC')).treinos, 'Descanso');
  const by = dia => back.find(d => d.dia === dia);

  it('mantém os dias, focos, séries, reps, descanso e técnica', () => {
    expect(by('Segunda').foco).toBe('Peito / Tríceps');
    const supino = by('Segunda').exercicios[0];
    expect(supino).toMatchObject({ nome: 'Supino Reto com Barra', series: '4', reps: '8-10', descanso: '90s', tecnica: 'Carga alta, técnica travada' });
    expect(by('Quarta').exercicios[0]).toMatchObject({ nome: 'Agachamento Livre', series: '5', reps: '5', descanso: '3min', tecnica: 'Profundo' });
    expect(by('Terça').exercicios).toHaveLength(0);
  });

  it('item por tempo volta com os segundos', () => {
    const prancha = by('Segunda').exercicios.find(e => /Prancha/.test(e.nome));
    expect(prancha).toMatchObject({ series: '3', reps: '45s', descanso: '45s' });
  });
});

describe('parsePlanLine com descanso', () => {
  it('entende "desc 90s", "descanso 2 min" e "desc: 60s"', () => {
    expect(parsePlanLine('Supino 4x10 desc 90s').descanso).toBe('90s');
    expect(parsePlanLine('Supino 4x10 · descanso 2 min · cotovelos fixos')).toMatchObject({ descanso: '2min', tecnica: 'Cotovelos fixos' });
    expect(parsePlanLine('Remada 3x12 desc: 60s').descanso).toBe('60s');
  });
  it('sem descanso segue vazio e a técnica não muda', () => {
    expect(parsePlanLine('Supino 4x10 pausa no peito')).toMatchObject({ descanso: '', tecnica: 'Pausa no peito' });
  });
});
