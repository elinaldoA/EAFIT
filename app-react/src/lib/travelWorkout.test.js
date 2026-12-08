import { describe, it, expect, beforeEach } from 'vitest';
import { travelDay, isTravelOn, setTravel } from './travelWorkout';
import { estimateMinutes } from './quickWorkout';
import { EXERCISE_GIFS } from '../data/exerciseGifs';

describe('modo viagem', () => {
  const day = { dia: 'Terça', foco: 'Peito', exercicios: [{ nome: 'Supino' }], pos: [{ nome: 'Esteira' }] };
  beforeEach(() => localStorage.clear());

  it('troca os exercícios por um circuito de uns 20 minutos com GIF, sem mexer no plano', () => {
    const travel = travelDay(day);
    expect(travel.dia).toBe('Terça');
    expect(travel.pos).toEqual([]);
    expect(travel.exercicios.filter(e => !EXERCISE_GIFS[e.nome])).toEqual([]);
    expect(estimateMinutes(travel)).toBeGreaterThanOrEqual(15);
    expect(estimateMinutes(travel)).toBeLessThanOrEqual(22);
    expect(day.exercicios).toEqual([{ nome: 'Supino' }]);
  });

  it('vale só para o dia escolhido', () => {
    setTravel('Terça', true, '2026-12-08');
    expect(isTravelOn('Terça', '2026-12-08')).toBe(true);
    expect(isTravelOn('Terça', '2026-12-09')).toBe(false);
    setTravel('Terça', false);
    expect(isTravelOn('Terça', '2026-12-08')).toBe(false);
  });
});
