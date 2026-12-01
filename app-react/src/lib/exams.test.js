import { describe, it, expect, vi } from 'vitest';

vi.mock('./supabase', () => ({ db: {} }));

import { MARKERS, parseValue, fmtValue, refStatus, refText, latestByMarker, cleanExamForm } from './exams';

describe('parseValue', () => {
  it('lê vírgula e ponto', () => {
    expect(parseValue('glicemia', '92')).toBe(92);
    expect(parseValue('hba1c', '5,7')).toBe(5.7);
    expect(parseValue('tsh', '0.45')).toBe(0.45);
  });
  it('rejeita vazio, texto, marcador desconhecido e fora do limite', () => {
    expect(parseValue('glicemia', '')).toBeNull();
    expect(parseValue('glicemia', 'abc')).toBeNull();
    expect(parseValue('nada', '5')).toBeNull();
    expect(parseValue('body_fat', '1')).toBeNull();
    expect(parseValue('body_fat', '90')).toBeNull();
  });
});

describe('marcadores', () => {
  it('as chaves batem com as aceitas pelo banco', () => {
    expect(MARKERS.map(m => m.key).sort()).toEqual([
      'body_fat', 'col_total', 'ferritina', 'glicemia', 'hba1c', 'hdl', 'lean_mass', 'ldl',
      'muscle_mass', 'triglicerides', 'tsh', 'visceral_fat', 'vit_d',
    ].sort());
  });
});

describe('refStatus / refText / fmtValue', () => {
  it('compara com a faixa de referência', () => {
    expect(refStatus('glicemia', 92)).toBe('ok');
    expect(refStatus('glicemia', 105)).toBe('high');
    expect(refStatus('glicemia', 60)).toBe('low');
    expect(refStatus('hdl', 35)).toBe('low');
    expect(refStatus('hdl', 60)).toBe('ok');
    expect(refStatus('ldl', 130)).toBe('high');
  });
  it('sem faixa: null', () => {
    expect(refStatus('body_fat', 20)).toBeNull();
    expect(refText('ferritina')).toBe('');
  });
  it('texto da faixa e do valor', () => {
    expect(refText('glicemia')).toBe('70 a 99 mg/dL');
    expect(refText('ldl')).toBe('até 129 mg/dL');
    expect(refText('hdl')).toBe('a partir de 40 mg/dL');
    expect(fmtValue('hba1c', 5.7)).toBe('5,7 %');
    expect(fmtValue('visceral_fat', 8)).toBe('8');
  });
});

describe('latestByMarker', () => {
  const rows = [
    { marker: 'glicemia', date: '2027-01-10', value: 98 },
    { marker: 'glicemia', date: '2027-03-10', value: 90 },
    { marker: 'body_fat', date: '2027-02-01', value: 25 },
  ];
  it('último valor, anterior e diferença, na ordem dos marcadores', () => {
    const out = latestByMarker(rows);
    expect(out.map(o => o.marker)).toEqual(['body_fat', 'glicemia']);
    expect(out[1]).toEqual({ marker: 'glicemia', date: '2027-03-10', value: 90, count: 2, prev: 98, diff: -8 });
    expect(out[0].diff).toBeNull();
  });
});

describe('cleanExamForm', () => {
  const today = '2027-03-20';
  it('aceita só os campos preenchidos', () => {
    expect(cleanExamForm({ date: '2027-03-10', values: { glicemia: '92', ldl: '', hdl: '55' }, today }))
      .toEqual({ ok: true, value: { date: '2027-03-10', items: [{ marker: 'glicemia', value: 92 }, { marker: 'hdl', value: 55 }] } });
  });
  it('recusa data futura, vazio e valor inválido', () => {
    expect(cleanExamForm({ date: '2027-03-21', values: { glicemia: '92' }, today }).ok).toBe(false);
    expect(cleanExamForm({ date: '2027-03-10', values: {}, today }).ok).toBe(false);
    expect(cleanExamForm({ date: '2027-03-10', values: { glicemia: 'x' }, today }).ok).toBe(false);
    expect(cleanExamForm({ date: '', values: { glicemia: '92' }, today }).ok).toBe(false);
  });
});
