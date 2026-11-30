import { describe, it, expect, vi, beforeEach } from 'vitest';

const h = vi.hoisted(() => ({ calls: [], existing: {}, failTable: null, insertedIds: [] }));

// Mock mínimo do cliente: registra o que foi enviado e devolve o que a conta "já tem".
vi.mock('./supabase', () => {
  const from = table => {
    const q = {
      select(cols) { q._select = cols; return q; },
      eq() { return q; },
      limit() { return Promise.resolve({ data: h.existing[table] || [], error: null }); },
      insert(rows) {
        h.calls.push({ table, op: 'insert', rows });
        const res = { data: null, error: h.failTable === table ? new Error('x') : null };
        const thenable = {
          select: () => Promise.resolve({ data: rows.map((_, i) => ({ id: `new-${table}-${h.insertedIds.length + i}` })), error: res.error }),
          then: (ok, bad) => Promise.resolve(res).then(ok, bad),
        };
        return thenable;
      },
      upsert(rows, opts) {
        h.calls.push({ table, op: 'upsert', rows, opts });
        return Promise.resolve({ error: h.failTable === table ? new Error('x') : null });
      },
    };
    return q;
  };
  return { db: { from } };
});
vi.mock('./tracking', () => ({ trackFeature: vi.fn() }));

import { parseBackup, summarizeBackup, cleanProfile, restoreBackup, PROFILE_KEYS } from './backupRestore';

const BACKUP = {
  exportedAt: '2026-10-01T12:00:00.000Z',
  profile: { email: 'a@b.com', createdAt: 'x', nome: 'Ana', peso: '60', quietFrom: 22, savedMeals: [{ id: 'm1' }], pauses: [{ from: 'a' }] },
  workouts: [
    { id: 'w1', workout_date: '2026-09-01', day_of_week: 'Segunda', completed: true, rating: 4, duration_seconds: 3600 },
    { id: 'w2', workout_date: '2026-09-02', day_of_week: 'Terça', completed: true },
    { id: 'w3', workout_date: 'lixo', day_of_week: 'x' },
  ],
  exerciseSets: [
    { workout_id: 'w1', exercise_name: 'Supino', set_number: 1, carga: 60, reps: 10, completed: true },
    { workout_id: 'w2', exercise_name: 'Agachamento', set_number: 1, carga: 80, reps: 8, completed: true },
    { workout_id: 'zz', exercise_name: 'Órfã', set_number: 1 },
  ],
  weightLogs: [{ log_date: '2026-09-01', peso: 70 }, { log_date: '2026-09-02', peso: 'abc' }, { log_date: '2026-09-03', peso: 71 }],
  waterLogs: [{ log_date: '2026-09-01', amount_ml: 2500 }],
  proteinLogs: [{ log_date: '2026-09-01', amount_g: 120, kcal: 2200, carbs_g: 250, fat_g: 70 }],
  nutritionEntries: [
    { log_date: '2026-09-01', meal: 'almoco', name: 'Arroz', kcal: 130, protein_g: 3, micros: { ca: 5, bad: 1 } },
    { log_date: '2026-09-01', meal: 'xyz', name: 'Feijão', kcal: 90, protein_g: 6 },
    { log_date: '2026-09-01', meal: 'almoco', name: 'Arroz', kcal: 130, protein_g: 3 },
  ],
  bodyMeasurements: [{ measured_on: '2026-09-01', cintura: 80, braco: 5 }],
  dailyCheckins: [{ checkin_date: '2026-09-01', energy: 4, sleep: 3, mood: 5 }, { checkin_date: '2026-09-02', energy: 9, sleep: 3, mood: 5 }],
};

beforeEach(() => { h.calls = []; h.existing = {}; h.failTable = null; h.insertedIds = []; });

describe('parseBackup', () => {
  it('aceita só o arquivo do backup completo', () => {
    expect(parseBackup(JSON.stringify(BACKUP)).backup.exportedAt).toBe(BACKUP.exportedAt);
    expect(parseBackup('').error).toBe('empty');
    expect(parseBackup('   ').error).toBe('empty');
    expect(parseBackup('{oops').error).toBe('invalid');
    expect(parseBackup('[1,2]').error).toBe('not_backup');
    expect(parseBackup('{"a":1}').error).toBe('not_backup');
    expect(parseBackup(JSON.stringify({ exportedAt: 'x' })).error).toBe('not_backup');
    expect(parseBackup('x'.repeat(31 * 1024 * 1024)).error).toBe('too_big');
  });
});

describe('cleanProfile / summarizeBackup', () => {
  it('só as preferências permitidas voltam do perfil', () => {
    const p = cleanProfile(BACKUP.profile);
    expect(Object.keys(p).sort()).toEqual(['nome', 'peso', 'quietFrom', 'savedMeals'].sort());
    expect(p.email).toBeUndefined();
    expect(p.pauses).toBeUndefined();
    expect(cleanProfile(null)).toEqual({});
    expect(PROFILE_KEYS).not.toContain('email');
  });
  it('conta o que há no arquivo, ignorando linhas tortas', () => {
    expect(summarizeBackup(BACKUP)).toEqual({
      exportedAt: '2026-10-01', profile: true, workouts: 2, sets: 3, weights: 2, water: 1, protein: 1, entries: 3, measurements: 1, checkins: 2, sleep: 0,
    });
  });
});

describe('restoreBackup', () => {
  it('restaura cada seção, higieniza os valores e liga as séries aos treinos novos', async () => {
    const updateProfile = vi.fn().mockResolvedValue({});
    const { restored, failed } = await restoreBackup('u1', BACKUP, { updateProfile });
    expect(failed).toEqual([]);
    expect(updateProfile).toHaveBeenCalledWith(expect.objectContaining({ nome: 'Ana', quietFrom: 22 }));
    expect(updateProfile.mock.calls[0][0].email).toBeUndefined();

    const by = (table, op) => h.calls.filter(c => c.table === table && c.op === op).flatMap(c => c.rows);
    expect(by('weight_logs', 'insert')).toEqual([
      { user_id: 'u1', log_date: '2026-09-01', weight: 70 }, { user_id: 'u1', log_date: '2026-09-03', weight: 71 },
    ]);
    const water = h.calls.find(c => c.table === 'water_logs');
    expect(water.opts).toEqual({ onConflict: 'user_id,log_date', ignoreDuplicates: true });
    expect(water.rows).toEqual([{ user_id: 'u1', log_date: '2026-09-01', amount_ml: 2500 }]);
    expect(by('protein_logs', 'upsert')[0]).toMatchObject({ amount_g: 120, kcal: 2200, carbs_g: 250, fat_g: 70 });
    expect(by('body_measurements', 'upsert')[0]).toMatchObject({ cintura: 80, braco: null });
    expect(by('daily_checkins', 'upsert')).toHaveLength(1);

    const entries = by('nutrition_entries', 'insert');
    expect(entries).toHaveLength(2); // o "Arroz" repetido é descartado
    expect(entries[0]).toMatchObject({ user_id: 'u1', meal: 'almoco', name: 'Arroz', micros: { ca: 5 } });
    expect(entries[1].meal).toBe('outro');
    expect(entries[0].id).not.toBe(entries[1].id);

    expect(by('workouts', 'insert').map(w => w.workout_date)).toEqual(['2026-09-01', '2026-09-02']);
    const sets = by('exercise_sets', 'upsert');
    expect(sets).toHaveLength(2); // a série órfã fica de fora
    expect(sets[0].workout_id).toMatch(/^new-workouts-/);
    expect(restored.workouts).toBe(2);
    expect(restored.weights).toBe(2);
  });

  it('não mexe no que a conta já tem: dia de peso e de treino existentes são pulados', async () => {
    h.existing = { weight_logs: [{ log_date: '2026-09-01' }], workouts: [{ workout_date: '2026-09-01' }], nutrition_entries: [{ log_date: '2026-09-01', meal: 'almoco', name: 'Arroz', kcal: 130, protein_g: 3 }] };
    const { restored } = await restoreBackup('u1', BACKUP, {});
    const by = (table, op) => h.calls.filter(c => c.table === table && c.op === op).flatMap(c => c.rows);
    expect(by('weight_logs', 'insert').map(r => r.log_date)).toEqual(['2026-09-03']);
    expect(by('workouts', 'insert').map(w => w.workout_date)).toEqual(['2026-09-02']);
    expect(by('nutrition_entries', 'insert').map(e => e.name)).toEqual(['Feijão']);
    expect(by('exercise_sets', 'upsert').every(s => s.exercise_name === 'Agachamento')).toBe(true);
    expect(restored.workouts).toBe(1);
  });

  it('uma seção que falha não derruba as outras e aparece no relatório', async () => {
    h.failTable = 'water_logs';
    const { restored, failed } = await restoreBackup('u1', BACKUP, {});
    expect(failed).toEqual(['water']);
    expect(restored.water).toBe(0);
    expect(restored.weights).toBe(2);
    expect(restored.workouts).toBe(2);
  });

  it('sem updateProfile ou sem preferências, o perfil é pulado', async () => {
    const { restored } = await restoreBackup('u1', { ...BACKUP, profile: { email: 'x' } }, { updateProfile: vi.fn() });
    expect(restored.profile).toBe(0);
  });
});
