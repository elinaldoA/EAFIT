// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { pickAutoSuggestion, wasAutoFilled, markAutoFilled, hasSetInput } from './autoSuggest';

beforeEach(() => localStorage.clear());

describe('pickAutoSuggestion', () => {
  const suggestion = { suggestedCarga: 42.5, suggestedReps: 8 };
  it('usa a progressão', () => {
    expect(pickAutoSuggestion({ suggestion, plateau: null, ex: {} })).toEqual({ carga: 42.5, reps: 8 });
  });
  it('sem alvo de reps devolve reps nulo', () => {
    expect(pickAutoSuggestion({ suggestion: { suggestedCarga: 20 }, plateau: null, ex: {} })).toEqual({ carga: 20, reps: null });
  });
  it('platô vence a progressão e usa o deload', () => {
    expect(pickAutoSuggestion({ suggestion, plateau: { suggestedDeload: 35 }, ex: {} })).toEqual({ carga: 35, reps: null });
  });
  it('semana leve e falta de histórico não preenchem', () => {
    expect(pickAutoSuggestion({ suggestion, plateau: null, ex: { deload: true } })).toBeNull();
    expect(pickAutoSuggestion({ suggestion: null, plateau: null, ex: {} })).toBeNull();
  });
});

describe('marcas do dia', () => {
  it('lembra que o exercício já foi preenchido hoje', () => {
    expect(wasAutoFilled('Segunda', 'Supino')).toBe(false);
    markAutoFilled('Segunda', 'Supino');
    expect(wasAutoFilled('Segunda', 'Supino')).toBe(true);
    expect(wasAutoFilled('Segunda', 'Remada')).toBe(false);
  });
  it('detecta carga, reps ou série marcada', () => {
    expect(hasSetInput('Segunda', 'Supino', 3)).toBe(false);
    localStorage.setItem('set_Segunda_Supino_2_reps', '8');
    expect(hasSetInput('Segunda', 'Supino', 3)).toBe(true);
    localStorage.clear();
    localStorage.setItem('set_Segunda_Supino_3_done', 'true');
    expect(hasSetInput('Segunda', 'Supino', 3)).toBe(true);
  });
});
