import { describe, it, expect } from 'vitest';
import { isBodyweightName, isBodyweight, extraLoadLabel } from './bodyweight';
import { estimateOneRepMax } from './records';

describe('isBodyweightName', () => {
  it.each(['Barra Fixa', 'Paralelas (Peito)', 'Flexão de Braço', 'Remada Invertida', 'Abdominal Infra', 'Elevação de Pernas', 'Mergulho no Banco'])(
    '%s é peso corporal', nome => expect(isBodyweightName(nome)).toBe(true));

  it.each(['Supino Reto com Barra', 'Abdominal Polia (Corda)', 'Barra Fixa Assistida na Máquina', 'Leg Press 45°', '🔷 Prancha com Peso'])(
    '%s não é', nome => expect(isBodyweightName(nome)).toBe(false));
});

describe('isBodyweight', () => {
  it('usa o equipamento da biblioteca quando há', () => {
    expect(isBodyweight('Agachamento Búlgaro', { equipamento: 'peso corporal' })).toBe(true);
    expect(isBodyweight('Agachamento Búlgaro', { equipamento: 'halteres' })).toBe(false);
    expect(isBodyweight('Barra Fixa', null)).toBe(true);
  });
});

describe('carga extra', () => {
  it('rótulo com sinal', () => {
    expect(extraLoadLabel(10, 'kg')).toBe('+10 kg');
    expect(extraLoadLabel(-20, 'lb')).toBe('−20 lb');
    expect(extraLoadLabel(0, 'kg')).toBe('');
    expect(extraLoadLabel('', 'kg')).toBe('');
  });
  it('assistência menor é número maior: o recorde segue a ordem numérica', () => {
    expect(-15 > -20).toBe(true);
    expect(estimateOneRepMax(-15, 8)).toBeGreaterThan(estimateOneRepMax(-20, 8));
  });
});
