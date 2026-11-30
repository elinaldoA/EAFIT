import { describe, it, expect, vi } from 'vitest';

vi.mock('./supabase', () => ({ db: {} }));

import { normalizeTime, parseTimes, cleanSupplement, dosesForDay, adherence, nextDose } from './supplements';

describe('normalizeTime', () => {
  it('aceita formatos comuns', () => {
    expect(normalizeTime('8')).toBe('08:00');
    expect(normalizeTime('8:5')).toBe('08:05');
    expect(normalizeTime('830')).toBe('08:30');
    expect(normalizeTime('0830')).toBe('08:30');
    expect(normalizeTime('22h')).toBe('22:00');
    expect(normalizeTime('14:30')).toBe('14:30');
  });
  it('rejeita inválidos', () => {
    expect(normalizeTime('25')).toBeNull();
    expect(normalizeTime('12:60')).toBeNull();
    expect(normalizeTime('abc')).toBeNull();
    expect(normalizeTime('')).toBeNull();
  });
});

describe('parseTimes', () => {
  it('separa, ordena e tira repetidos', () => {
    expect(parseTimes('22h, 8 e 14:30')).toEqual(['08:00', '14:30', '22:00']);
    expect(parseTimes('8, 08:00')).toEqual(['08:00']);
  });
  it('null se algum for inválido, vazio ou passar do limite', () => {
    expect(parseTimes('8, 99')).toBeNull();
    expect(parseTimes('')).toBeNull();
    expect(parseTimes('1,2,3,4,5,6,7')).toBeNull();
  });
});

describe('cleanSupplement', () => {
  it('limpa e aceita horários em texto', () => {
    const r = cleanSupplement({ name: '  Creatina   mono ', dose: ' 5 g ', kind: 'suplemento', times: '8' });
    expect(r).toEqual({ ok: true, value: { name: 'Creatina mono', dose: '5 g', kind: 'suplemento', times: ['08:00'] } });
  });
  it('dose vazia vira null e tipo desconhecido vira suplemento', () => {
    const r = cleanSupplement({ name: 'X', dose: '', kind: 'outro', times: ['09:00'] });
    expect(r.value.dose).toBeNull();
    expect(r.value.kind).toBe('suplemento');
  });
  it('erros', () => {
    expect(cleanSupplement({ name: ' ', times: '8' }).ok).toBe(false);
    expect(cleanSupplement({ name: 'X', times: 'zz' }).ok).toBe(false);
    expect(cleanSupplement({ name: 'x'.repeat(81), times: '8' }).ok).toBe(false);
  });
});

const items = [
  { id: 'a', name: 'Creatina', dose: '5 g', kind: 'suplemento', times: ['08:00'], active: true, createdOn: '2027-03-01' },
  { id: 'b', name: 'Losartana', dose: '', kind: 'medicamento', times: ['08:00', '20:00'], active: true, createdOn: '2027-03-01' },
  { id: 'c', name: 'Pausado', dose: '', kind: 'suplemento', times: ['10:00'], active: false, createdOn: '2027-03-01' },
];
const logs = [
  { supplement_id: 'a', log_date: '2027-03-14', slot: '08:00' },
  { supplement_id: 'b', log_date: '2027-03-14', slot: '08:00' },
  { supplement_id: 'a', log_date: '2027-03-13', slot: '08:00' },
];

describe('dosesForDay', () => {
  it('lista só os ativos, em ordem de horário, marcando o que foi tomado', () => {
    const d = dosesForDay(items, logs, '2027-03-14');
    expect(d.map(x => `${x.item.id}@${x.slot}:${x.taken}`)).toEqual(['a@08:00:true', 'b@08:00:true', 'b@20:00:false']);
  });
  it('ignora dias antes do cadastro', () => {
    expect(dosesForDay(items, logs, '2027-02-28')).toEqual([]);
  });
});

describe('adherence', () => {
  it('hoje só conta doses que já passaram do horário (ou já tomadas)', () => {
    const r = adherence(items, logs, '2027-03-14', '12:00', 1);
    expect(r).toEqual({ expected: 2, done: 2, pct: 100 });
    const later = adherence(items, logs, '2027-03-14', '21:00', 1);
    expect(later).toEqual({ expected: 3, done: 2, pct: 67 });
  });
  it('soma os dias anteriores', () => {
    const r = adherence(items, logs, '2027-03-14', '23:59', 2);
    // 14/03: 3 doses (2 tomadas); 13/03: 3 doses (1 tomada)
    expect(r).toEqual({ expected: 6, done: 3, pct: 50 });
  });
  it('sem itens não há porcentagem', () => {
    expect(adherence([], [], '2027-03-14').pct).toBeNull();
  });
});

describe('nextDose', () => {
  const doses = dosesForDay(items, logs, '2027-03-14');
  it('próxima não tomada a partir de agora', () => {
    expect(nextDose(doses, '09:00').slot).toBe('20:00');
  });
  it('sem nenhuma à frente, devolve a atrasada; sem pendências, null', () => {
    expect(nextDose(doses, '22:00').slot).toBe('20:00');
    expect(nextDose(doses.map(d => ({ ...d, taken: true })), '09:00')).toBeNull();
  });
});
