import { describe, it, expect } from 'vitest';
import { workoutHighlights } from './shareCard';

const set = (carga, done = true) => ({ carga, done });

describe('selos do cartão do treino', () => {
  it('recorde, maior carga feita e sequência, nessa ordem', () => {
    expect(workoutHighlights({
      records: ['Supino reto'], streak: 12,
      exercises: [{ nome: 'Supino reto', sets: [set(80), set(82), set(120, false)] }],
    })).toEqual(['🏆 Recorde: Supino reto', '💪 Supino reto: 82 kg', '🔥 12 dias seguidos']);
  });

  it('vários recordes viram um selo só', () => {
    expect(workoutHighlights({ records: ['A', 'B'] })).toEqual(['🏆 2 recordes batidos']);
  });

  it('cardio, série por tempo e sequência de um dia não entram', () => {
    expect(workoutHighlights({
      streak: 1,
      exercises: [{ nome: 'Esteira', cardio: true, sets: [set(5)] }, { nome: 'Prancha', timed: true, sets: [set(10)] }],
    })).toEqual([]);
  });

  it('respeita o máximo pedido', () => {
    expect(workoutHighlights({ records: ['A'], streak: 3, exercises: [{ nome: 'A', sets: [set(10)] }] }, 2)).toHaveLength(2);
  });
});
