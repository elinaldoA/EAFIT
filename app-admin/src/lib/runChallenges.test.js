import { describe, it, expect, vi } from 'vitest';

vi.mock('./supabase', () => ({ db: {} }));

import { SPORTS, validateChallenge, toDraft, challengeSituation, goalText, valueText, friendlyChallengeError, EMPTY_CHALLENGE } from './runChallenges';

const ok = { title: 'Desafio de dezembro', description: '', metric: 'km', goal: '100', start_date: '2026-12-01', end_date: '2026-12-31' };

describe('validateChallenge', () => {
  it('aceita um desafio válido e normaliza os campos', () => {
    const r = validateChallenge({ ...ok, title: '  Desafio de dezembro  ', goal: '42,5' });
    expect(r.ok).toBe(true);
    expect(r.value).toEqual({ title: 'Desafio de dezembro', description: null, metric: 'km', goal: 42.5, start_date: '2026-12-01', end_date: '2026-12-31' });
  });

  it('recusa nome curto, meta inválida e tipo desconhecido', () => {
    expect(validateChallenge({ ...ok, title: 'ab' }).errors.title).toBeTruthy();
    expect(validateChallenge({ ...ok, goal: '' }).errors.goal).toBeTruthy();
    expect(validateChallenge({ ...ok, goal: '0' }).errors.goal).toBeTruthy();
    expect(validateChallenge({ ...ok, goal: '-5' }).errors.goal).toBeTruthy();
    expect(validateChallenge({ ...ok, metric: 'pace' }).errors.metric).toBeTruthy();
  });

  it('número de corridas precisa ser inteiro', () => {
    expect(validateChallenge({ ...ok, metric: 'runs', goal: '12,5' }).errors.goal).toMatch(/inteiro/);
    expect(validateChallenge({ ...ok, metric: 'runs', goal: '12' }).ok).toBe(true);
  });

  it('período: fim depois do início e até 92 dias', () => {
    expect(validateChallenge({ ...ok, end_date: '2026-11-30' }).errors.end_date).toMatch(/antes do início/);
    expect(validateChallenge({ ...ok, end_date: '2027-03-31' }).errors.end_date).toMatch(/92 dias/);
    expect(validateChallenge({ ...ok, end_date: '2027-03-03' }).ok).toBe(true);
    expect(validateChallenge({ ...ok, start_date: '' }).errors.start_date).toBeTruthy();
  });

  it('descrição passa de 300 caracteres', () => {
    expect(validateChallenge({ ...ok, description: 'x'.repeat(301) }).errors.description).toBeTruthy();
  });
});

describe('helpers', () => {
  it('toDraft devolve o formulário a partir da linha do banco', () => {
    const d = toDraft({ title: 'X', description: null, metric: 'hours', goal: 10, start_date: '2026-12-01', end_date: '2026-12-31' });
    expect(d).toEqual({ ...EMPTY_CHALLENGE, title: 'X', metric: 'hours', goal: '10', start_date: '2026-12-01', end_date: '2026-12-31' });
    expect(toDraft({ ...ok, goal: 42.5 }).goal).toBe('42,5');
    expect(toDraft({ ...ok, goal: '100.0' }).goal).toBe('100');
  });

  it('situação pelo período', () => {
    const c = { start_date: '2026-12-01', end_date: '2026-12-31' };
    expect(challengeSituation(c, '2026-11-30')).toBe('futuro');
    expect(challengeSituation(c, '2026-12-31')).toBe('ativo');
    expect(challengeSituation(c, '2027-01-01')).toBe('encerrado');
  });

  it('textos de meta e de total', () => {
    expect(goalText({ metric: 'km', goal: 100 })).toBe('100 km');
    expect(goalText({ metric: 'hours', goal: 7.5 })).toBe('7,5 h');
    expect(goalText({ metric: 'runs', goal: 12 })).toBe('12 corridas');
    expect(valueText('km', 30.04)).toBe('30 km');
    expect(valueText('hours', 2.25)).toBe('2,3 h');
    expect(valueText('runs', 7)).toBe('7');
  });

  it('erro amigável quando falta a migration ou o papel', () => {
    expect(friendlyChallengeError({ code: '42P01' })).toMatch(/migration/);
    expect(friendlyChallengeError({ message: 'new row violates row-level security policy' })).toMatch(/papel/);
    expect(friendlyChallengeError({ message: 'forbidden' })).toMatch(/papel/);
    expect(friendlyChallengeError({ message: 'outro' })).toBe('outro');
  });
});

describe('desafios do Walk', () => {
  const base = { title: 'Dezembro: 200 mil passos', description: '', metric: 'steps', goal: '200000', start_date: '2027-01-01', end_date: '2027-01-31' };

  it('aceita passos, km e caminhadas', () => {
    expect(validateChallenge(base, 'walk').ok).toBe(true);
    expect(validateChallenge({ ...base, metric: 'km', goal: '50,5' }, 'walk').ok).toBe(true);
    expect(validateChallenge({ ...base, metric: 'walks', goal: '20' }, 'walk').ok).toBe(true);
  });

  it('passos e caminhadas precisam de número inteiro; horas não existem no Walk', () => {
    expect(validateChallenge({ ...base, goal: '1000,5' }, 'walk').errors.goal).toBeTruthy();
    expect(validateChallenge({ ...base, metric: 'hours', goal: '10' }, 'walk').errors.metric).toBeTruthy();
    expect(validateChallenge({ ...base, metric: 'steps' }, 'run').errors.metric).toBeTruthy();
  });

  it('meta de passos vai além do teto do Run', () => {
    expect(validateChallenge({ ...base, goal: '5000000' }, 'walk').ok).toBe(true);
    expect(validateChallenge({ ...base, goal: '20000000' }, 'walk').errors.goal).toBeTruthy();
  });

  it('textos na unidade do Walk', () => {
    expect(goalText({ metric: 'steps', goal: 200000 }, 'walk')).toBe('200.000 passos');
    expect(valueText('steps', 1234.4, 'walk')).toBe('1.234');
    expect(valueText('km', 12.34, 'walk')).toBe('12,3 km');
    expect(SPORTS.walk.table).toBe('walk_challenges');
    expect(friendlyChallengeError({ code: '42P01' }, 'walk')).toContain('20270407010000');
  });
});
