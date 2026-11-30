import { describe, it, expect } from 'vitest';
import { kgToUnit, unitToKg, toInputText, toKgText, fmtLoad, unitLabel } from './units';
import { weightUnit, autoSuggestOn } from './trainingPrefs';

describe('units', () => {
  it('kg não muda nada', () => {
    expect(kgToUnit(62.5, 'kg')).toBe(62.5);
    expect(unitToKg('62,5', 'kg')).toBe(62.5);
    expect(toInputText('42.5', 'kg')).toBe('42.5');
    expect(toKgText('42,', 'kg')).toBe('42,');
    expect(fmtLoad(62.5, 'kg')).toBe('62,5');
  });

  it('converte kg ↔ lb sem desviar ao ir e voltar', () => {
    expect(kgToUnit(100, 'lb')).toBe(220.5);
    for (const lb of [45, 95, 135, 185, 225, 315, 12.5]) {
      const kg = unitToKg(lb, 'lb');
      expect(kgToUnit(kg, 'lb')).toBe(lb);
    }
  });

  it('aceita vírgula e texto vazio ou inválido', () => {
    expect(unitToKg('135,5', 'lb')).toBeCloseTo(61.462, 3);
    expect(toKgText('', 'lb')).toBe('');
    expect(toKgText('abc', 'lb')).toBe('');
    expect(toInputText('', 'lb')).toBe('');
    expect(kgToUnit(null, 'lb')).toBeNull();
    expect(fmtLoad(undefined, 'lb')).toBe('–');
  });

  it('campo de série: guardado em kg, mostrado em lb', () => {
    const typed = '135';
    const stored = toKgText(typed, 'lb');
    expect(stored).toBe('61.235');
    expect(toInputText(stored, 'lb')).toBe('135');
    expect(unitLabel('lb')).toBe('lb');
    expect(unitLabel(undefined)).toBe('kg');
  });
});

describe('trainingPrefs', () => {
  it('lê a unidade e a carga automática da conta', () => {
    expect(weightUnit({ user_metadata: { weightUnit: 'lb' } })).toBe('lb');
    expect(weightUnit({ user_metadata: { weightUnit: 'stone' } })).toBe('kg');
    expect(weightUnit(null)).toBe('kg');
    expect(autoSuggestOn({ user_metadata: { autoSuggest: true } })).toBe(true);
    expect(autoSuggestOn({ user_metadata: {} })).toBe(false);
  });
});
