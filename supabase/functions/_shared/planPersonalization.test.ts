import { assert, assertEquals } from 'jsr:@std/assert@1';
import { applySafeCardio } from './planPersonalization.ts';
import { applyImcAdjustment, type Day } from './workoutAdjustments.ts';
import { pickExercisesForFoco } from './exerciseLibrary.ts';

const dia = (foco: string, nome: string): Day => ({
  dia: 'Segunda', foco, pos: [],
  exercicios: [{ nome, series: '4', reps: '50-60min', descanso: '-', tecnica: '' }],
});
const hiit = dia('Corrida Intervalada', 'Corrida Intervalada (HIIT)');
const longao = dia('Corrida Longa', 'Corrida Contínua (Longão)');

Deno.test('obesidade com 2 ou 3 treinos não perde dia de musculação', () => {
  for (const n of [2, 3]) {
    const out = applyImcAdjustment(Array.from({ length: n }, () => dia('Superiores', 'Supino')), 'obesidade', 'iniciante');
    assertEquals(out.map(d => d.foco), Array(n).fill('Superiores'));
    assert(out.every(d => d.exercicios[0].series === '3' && d.pos.some(p => p.nome.startsWith('🏃'))));
  }
});

Deno.test('applySafeCardio - HIIT e longão conforme o perfil', () => {
  for (const p of [{ nivel: 'iniciante' }, { idade: 65 }, { idade: 16 }, { bracket: 'obesidade' }]) {
    assertEquals(applySafeCardio([hiit], p)[0].exercicios[0].nome, 'Caminhada Rápida ou Bicicleta');
  }
  assertEquals(applySafeCardio([hiit], { nivel: 'avancado', idade: 30, bracket: 'normal' })[0], hiit);
  assertEquals(applySafeCardio([longao], { nivel: 'iniciante' })[0].exercicios[0].reps, '20-30min');
  assertEquals(applySafeCardio([longao], { idade: 65 })[0].exercicios[0].nome, 'Caminhada Rápida ou Bicicleta');
});

const row = (nome: string) => ({ nome, grupo_muscular: 'peito', tipo: 'composto', series: '3', reps: '10', descanso: '60s', tecnica: '' });

Deno.test('pickExercisesForFoco - evita repetir padrão no dia e exercício na semana', () => {
  const supinos = ['Supino Reto com Barra', 'Supino Reto com Halteres', 'Supino Reto no Smith', 'Supino Inclinado com Barra'].map(row);
  for (let i = 0; i < 50; i++) {
    assert(pickExercisesForFoco(supinos, { count: 2 }).some(e => e.nome === 'Supino Inclinado com Barra'));
    assertEquals(pickExercisesForFoco(['A', 'B', 'C', 'D'].map(row), { count: 2, usados: new Set(['A', 'B']) }).map(e => e.nome).sort(), ['C', 'D']);
  }
});
