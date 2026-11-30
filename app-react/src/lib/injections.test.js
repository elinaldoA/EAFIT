import { describe, it, expect, vi } from 'vitest';

vi.mock('./supabase', () => ({ db: {} }));

import { parseDose, fmtDose, nextSite, dueDate, injectionStatus, doseSummary, weightChange, cleanDose, BRANDS, SITES } from './injections';

describe('parseDose / fmtDose', () => {
  it('lê vírgula e ponto', () => {
    expect(parseDose('2,5')).toBe(2.5);
    expect(parseDose('7.5')).toBe(7.5);
    expect(parseDose(15)).toBe(15);
    expect(fmtDose(2.5)).toBe('2,5 mg');
    expect(fmtDose(15)).toBe('15 mg');
  });
  it('rejeita vazio, texto e fora do limite', () => {
    expect(parseDose('')).toBeNull();
    expect(parseDose('abc')).toBeNull();
    expect(parseDose('0')).toBeNull();
    expect(parseDose('51')).toBeNull();
  });
});

describe('marcas', () => {
  it('as chaves batem com as aceitas pelo banco', () => {
    expect(BRANDS.map(b => b.key).sort()).toEqual(['mounjaro', 'outro', 'ozempic', 'wegovy']);
  });
  it('as doses do Mounjaro seguem de 2,5 em 2,5 até 15', () => {
    expect(BRANDS.find(b => b.key === 'mounjaro').doses).toEqual([2.5, 5, 7.5, 10, 12.5, 15]);
  });
  it('os locais batem com os aceitos pelo banco', () => {
    expect(SITES.map(s => s.key).sort()).toEqual(['abdomen_dir', 'abdomen_esq', 'braco_dir', 'braco_esq', 'coxa_dir', 'coxa_esq']);
  });
});

describe('nextSite', () => {
  it('gira o rodízio e volta ao começo', () => {
    expect(nextSite(null)).toBe('abdomen_dir');
    expect(nextSite('abdomen_dir')).toBe('abdomen_esq');
    expect(nextSite('braco_esq')).toBe('abdomen_dir');
  });
});

// 2027-03-19 é sexta-feira (weekday 5)
const tr = { id: 't', brand: 'mounjaro', weekday: 5, time: '08:00', startedOn: '2027-03-15', active: true };

describe('dueDate', () => {
  it('sem doses: primeiro dia combinado a partir do início', () => {
    expect(dueDate(tr, [])).toBe('2027-03-19');
  });
  it('depois de uma dose: o mesmo dia da semana, uma semana depois', () => {
    expect(dueDate(tr, [{ date: '2027-03-19', mg: 2.5 }])).toBe('2027-03-26');
  });
  it('dose tomada um dia atrasada volta para o dia combinado', () => {
    expect(dueDate(tr, [{ date: '2027-03-20', mg: 2.5 }])).toBe('2027-03-26');
  });
  it('usa a dose mais recente, em qualquer ordem', () => {
    expect(dueDate(tr, [{ date: '2027-03-26', mg: 2.5 }, { date: '2027-03-19', mg: 2.5 }])).toBe('2027-04-02');
  });
});

describe('injectionStatus', () => {
  const doses = [{ date: '2027-03-19', mg: 2.5 }]; // próxima: 26/03
  it('futura, hoje, atrasada e além do prazo', () => {
    expect(injectionStatus(tr, doses, '2027-03-23')).toEqual({ state: 'future', days: 3, due: '2027-03-26' });
    expect(injectionStatus(tr, doses, '2027-03-26').state).toBe('today');
    expect(injectionStatus(tr, doses, '2027-03-29')).toEqual({ state: 'late', days: 3, due: '2027-03-26' });
    expect(injectionStatus(tr, doses, '2027-03-30').state).toBe('late'); // 4 dias: dentro do prazo do Mounjaro
    expect(injectionStatus(tr, doses, '2027-03-31').state).toBe('skip'); // 5 dias: passou
  });
  it('Ozempic aceita até 5 dias; marca livre nunca pula', () => {
    expect(injectionStatus({ ...tr, brand: 'ozempic' }, doses, '2027-03-31').state).toBe('late');
    expect(injectionStatus({ ...tr, brand: 'outro' }, doses, '2027-05-01').state).toBe('late');
  });
});

describe('doseSummary', () => {
  it('conta as aplicações seguidas na dose atual', () => {
    const doses = [
      { date: '2027-03-19', mg: 2.5 }, { date: '2027-03-26', mg: 2.5 }, { date: '2027-04-02', mg: 2.5 }, { date: '2027-04-09', mg: 2.5 },
      { date: '2027-04-16', mg: 5 }, { date: '2027-04-23', mg: 5 },
    ];
    expect(doseSummary(doses)).toEqual({ total: 6, current: 5, sameDose: 2, since: '2027-04-16' });
  });
  it('sem doses', () => {
    expect(doseSummary([])).toEqual({ total: 0, current: null, sameDose: 0, since: null });
  });
});

describe('weightChange', () => {
  const w = [
    { log_date: '2027-03-10', peso: 100 },
    { log_date: '2027-03-30', peso: 97.5 },
    { log_date: '2027-04-20', peso: 95 },
  ];
  it('compara com o último peso de antes do início', () => {
    expect(weightChange(w, '2027-03-15')).toEqual({ from: 100, to: 95, diff: -5, since: '2027-03-10' });
  });
  it('sem peso antes, usa o primeiro depois do início', () => {
    expect(weightChange(w, '2027-03-01').from).toBe(100);
    expect(weightChange(w, '2027-03-12').from).toBe(100);
  });
  it('precisa de dois registros em dias diferentes', () => {
    expect(weightChange([{ log_date: '2027-03-10', peso: 100 }], '2027-03-01')).toBeNull();
    expect(weightChange(w.slice(2), '2027-03-01')).toBeNull();
  });
});

describe('cleanDose', () => {
  it('aceita data de hoje ou passada com dose válida', () => {
    expect(cleanDose({ date: '2027-03-19', mg: '2,5', today: '2027-03-19' })).toEqual({ ok: true, value: { date: '2027-03-19', mg: 2.5 } });
  });
  it('recusa futuro, data torta e dose inválida', () => {
    expect(cleanDose({ date: '2027-03-20', mg: '2,5', today: '2027-03-19' }).ok).toBe(false);
    expect(cleanDose({ date: '', mg: '2,5', today: '2027-03-19' }).ok).toBe(false);
    expect(cleanDose({ date: '2027-03-19', mg: 'x', today: '2027-03-19' }).ok).toBe(false);
  });
});
