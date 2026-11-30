// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { saveDaySwap, clearDaySwap, applyDaySwaps, readDaySwaps } from './daySwap';

const DATE = '2026-11-30';
const day = {
  dia: 'Segunda', foco: 'Peito',
  exercicios: [
    { id: 1, nome: 'Supino Reto com Barra', series: '4', reps: '8-10', descanso: '90s', tecnica: 'A' },
    { id: 2, nome: 'Crucifixo', series: '3', reps: '12', descanso: '60s', tecnica: 'B' },
  ],
  pos: [],
};

beforeEach(() => localStorage.clear());

describe('daySwap', () => {
  it('sem troca devolve o próprio dia', () => {
    expect(applyDaySwaps(day, DATE)).toBe(day);
  });

  it('troca o exercício mantendo séries, reps e descanso', () => {
    saveDaySwap('Segunda', 'Supino Reto com Barra', { nome: 'Supino Reto com Halteres', tecnica: 'C' }, DATE);
    const out = applyDaySwaps(day, DATE);
    expect(out.exercicios[0]).toMatchObject({ nome: 'Supino Reto com Halteres', series: '4', reps: '8-10', descanso: '90s', tecnica: 'C', swappedFrom: 'Supino Reto com Barra' });
    expect(out.exercicios[1].nome).toBe('Crucifixo');
    expect(day.exercicios[0].nome).toBe('Supino Reto com Barra'); // não muta o plano
  });

  it('trocar de novo aponta para o original do plano', () => {
    saveDaySwap('Segunda', 'Supino Reto com Barra', { nome: 'Supino Máquina' }, DATE);
    saveDaySwap('Segunda', 'Supino Máquina', { nome: 'Flexão' }, DATE);
    expect(readDaySwaps('Segunda', DATE)).toEqual({ 'Supino Reto com Barra': { nome: 'Flexão', tecnica: '' } });
    expect(applyDaySwaps(day, DATE).exercicios[0].nome).toBe('Flexão');
  });

  it('desfaz a troca', () => {
    saveDaySwap('Segunda', 'Crucifixo', { nome: 'Peck Deck' }, DATE);
    clearDaySwap('Segunda', 'Crucifixo', DATE);
    expect(applyDaySwaps(day, DATE)).toBe(day);
    expect(localStorage.getItem('day_swaps')).toBeNull();
  });

  it('vale só na data em que foi feita', () => {
    saveDaySwap('Segunda', 'Crucifixo', { nome: 'Peck Deck' }, DATE);
    expect(applyDaySwaps(day, '2026-12-01')).toBe(day);
  });

  it('ignora substituto que já está no dia', () => {
    saveDaySwap('Segunda', 'Supino Reto com Barra', { nome: 'Crucifixo' }, DATE);
    expect(applyDaySwaps(day, DATE).exercicios[0].nome).toBe('Supino Reto com Barra');
  });
});
