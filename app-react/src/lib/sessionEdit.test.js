import { describe, it, expect, vi, beforeEach } from 'vitest';

const h = vi.hoisted(() => ({ upsert: vi.fn() }));
vi.mock('./supabase', () => ({ db: { from: () => ({ upsert: (...a) => h.upsert(...a) }) } }));

import { canEditSession, parseSetDraft, initialDrafts, buildEdits, saveSessionEdits, draftKey } from './sessionEdit';

const session = {
  id: 'w1', date: '2026-11-20',
  exercises: [
    { nome: 'Supino', sets: [{ n: 1, carga: 60, reps: 8, done: true }, { n: 2, carga: null, reps: null, done: false }] },
    { nome: 'Esteira', cardio: true, sets: [{ n: 1, duracao: 20, distancia: 3, done: true }] },
    { nome: 'Prancha', timed: true, sets: [{ n: 1, duracaoS: 40, done: true }] },
  ],
};

beforeEach(() => h.upsert.mockReset().mockResolvedValue({ error: null }));

describe('canEditSession', () => {
  it('só dias anteriores a hoje e com id', () => {
    expect(canEditSession(session, '2026-11-30')).toBe(true);
    expect(canEditSession(session, '2026-11-20')).toBe(false);
    expect(canEditSession({ ...session, id: null }, '2026-11-30')).toBe(false);
  });
});

describe('parseSetDraft', () => {
  it('aceita vírgula, vazio e carga negativa (assistida)', () => {
    expect(parseSetDraft({ carga: '62,5', reps: '8' })).toEqual({ carga: 62.5, reps: 8 });
    expect(parseSetDraft({ carga: '', reps: '' })).toEqual({ carga: null, reps: null });
    expect(parseSetDraft({ carga: '-20', reps: '6' })).toEqual({ carga: -20, reps: 6 });
  });
  it('recusa texto, reps quebradas e valores absurdos', () => {
    expect(parseSetDraft({ carga: 'abc', reps: '8' })).toEqual({ error: 'carga' });
    expect(parseSetDraft({ carga: '60', reps: '8.5' })).toEqual({ error: 'reps' });
    expect(parseSetDraft({ carga: '5000', reps: '8' })).toEqual({ error: 'carga' });
    expect(parseSetDraft({ carga: '60', reps: '-1' })).toEqual({ error: 'reps' });
  });
});

describe('buildEdits', () => {
  it('rascunho igual ao original não gera nada, e cardio/tempo ficam de fora', () => {
    const drafts = initialDrafts(session);
    expect(Object.keys(drafts)).toEqual([draftKey('Supino', 1), draftKey('Supino', 2)]);
    expect(buildEdits(session, drafts)).toEqual({ rows: [], error: null });
  });

  it('só as séries alteradas viram linhas para gravar', () => {
    const drafts = initialDrafts(session);
    drafts[draftKey('Supino', 1)].carga = '62,5';
    drafts[draftKey('Supino', 2)] = { carga: '60', reps: '6', done: true };
    const { rows, error } = buildEdits(session, drafts);
    expect(error).toBeNull();
    expect(rows).toEqual([
      { workout_id: 'w1', exercise_name: 'Supino', set_number: 1, carga: 62.5, reps: 8, completed: true },
      { workout_id: 'w1', exercise_name: 'Supino', set_number: 2, carga: 60, reps: 6, completed: true },
    ]);
  });

  it('para na primeira série inválida e diz qual', () => {
    const drafts = initialDrafts(session);
    drafts[draftKey('Supino', 2)].reps = 'x';
    expect(buildEdits(session, drafts).error).toEqual({ nome: 'Supino', n: 2, field: 'reps' });
  });
});

describe('saveSessionEdits', () => {
  it('grava de uma vez pela chave do treino, exercício e série', async () => {
    const rows = [{ workout_id: 'w1', exercise_name: 'Supino', set_number: 1, carga: 62.5, reps: 8, completed: true }];
    await saveSessionEdits(rows);
    expect(h.upsert).toHaveBeenCalledWith(rows, { onConflict: 'workout_id,exercise_name,set_number' });
  });
  it('sem alteração não chama o banco e o erro sobe', async () => {
    await saveSessionEdits([]);
    expect(h.upsert).not.toHaveBeenCalled();
    h.upsert.mockResolvedValue({ error: new Error('rls') });
    await expect(saveSessionEdits([{ a: 1 }])).rejects.toThrow('rls');
  });
});
