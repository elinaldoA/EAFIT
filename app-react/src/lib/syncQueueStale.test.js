import { describe, it, expect, vi, beforeEach } from 'vitest';

const net = vi.hoisted(() => ({ online: true, calls: [] }));

vi.mock('./supabase', () => {
  const result = call => {
    if (!net.online) return Promise.resolve({ error: new Error('sem rede') });
    net.calls.push(call);
    return Promise.resolve({ error: null });
  };
  return {
    db: {
      from: table => ({
        upsert: row => result({ table, op: 'upsert', row }),
        delete: () => ({ eq: () => ({ eq: () => result({ table, op: 'delete' }) }) }),
      }),
    },
  };
});
vi.mock('./tracking', () => ({ trackFeature: () => {} }));
vi.mock('./queueStore', () => ({
  mirrorQueue: () => {}, readMirror: async () => null, clearMirror: () => {}, requestPersistence: () => {},
}));

import { enqueue, flushQueue, queueSize } from './syncQueue';
import { upsertWaterLog } from './waterLog';
import { saveEntryRow, deleteEntryRow } from './nutritionEntries';
import { upsertNutritionLog } from './proteinLog';
import { upsertWeightLog } from './weightLog';

const executors = {
  water_log: ({ userId, date, amountMl }) => upsertWaterLog(userId, date, amountMl),
  entry_save: ({ row }) => saveEntryRow(row),
  entry_delete: ({ userId, id }) => deleteEntryRow(userId, id),
};
const water = amountMl => ({ userId: 'u1', date: '2026-12-29', amountMl });
const row = { id: 'e1', user_id: 'u1', name: 'Ovo' };

beforeEach(() => {
  localStorage.clear();
  net.online = true;
  net.calls = [];
});

describe('fila offline não passa por cima de gravação nova', () => {
  it('água: o valor novo gravado com rede não é desfeito pelo antigo da fila', async () => {
    enqueue('water_log', water(500));
    await upsertWaterLog('u1', '2026-12-29', 900);
    await flushQueue(executors);
    expect(net.calls.map(c => c.row.amount_ml)).not.toContain(500);
    expect(net.calls.at(-1).row.amount_ml).toBe(900);
    expect(queueSize()).toBe(0);
  });

  it('apagar com rede cancela o salvar que ainda esperava na fila', async () => {
    enqueue('entry_save', { userId: 'u1', row });
    await deleteEntryRow('u1', 'e1');
    await flushQueue(executors);
    expect(net.calls.map(c => c.op)).toEqual(['delete']);
    expect(queueSize()).toBe(0);
  });

  it('desfazer (salvar de novo) cancela o apagar pendente', async () => {
    enqueue('entry_delete', { userId: 'u1', id: 'e1' });
    await saveEntryRow(row);
    await flushQueue(executors);
    expect(net.calls.map(c => c.op)).toEqual(['upsert']);
  });

  it('alimentação e peso: a fila antiga também não vence', async () => {
    const totals = protein => ({ protein, kcal: 0, carbs: 0, fat: 0 });
    enqueue('protein_log', { userId: 'u1', date: '2026-12-29', amountG: 10 });
    enqueue('nutrition_log', { userId: 'u1', date: '2026-12-29', totals: totals(20) });
    enqueue('weight_log', { userId: 'u1', date: '2026-12-29', peso: 80 });
    await upsertNutritionLog('u1', '2026-12-29', totals(50));
    await upsertWeightLog('u1', '2026-12-29', 78);
    net.calls = [];
    await flushQueue({
      nutrition_log: p => upsertNutritionLog(p.userId, p.date, p.totals),
      weight_log: p => upsertWeightLog(p.userId, p.date, p.peso),
      protein_log: () => { throw new Error('não deveria ser enviado'); },
    });
    expect(net.calls.map(c => c.row.amount_g ?? c.row.weight)).toEqual([50, 78]);
    expect(queueSize()).toBe(0);
  });

  it('item alterado enquanto a fila era enviada vai com o valor novo', async () => {
    enqueue('entry_save', { userId: 'u1', row });
    enqueue('water_log', water(500));
    await flushQueue({
      ...executors,
      entry_save: async () => { enqueue('water_log', water(700)); },
    });
    expect(net.calls.map(c => c.row.amount_ml)).toEqual([700]);
  });
});

describe('item recusado pelo banco', () => {
  it('sem permissão (treino apagado) também deixa de travar, depois de mais tentativas', async () => {
    enqueue('water_log', water(500));
    const denied = async () => { throw Object.assign(new Error('row-level security'), { code: '42501' }); };
    for (let i = 0; i < 9; i++) await flushQueue({ water_log: denied });
    expect(queueSize()).toBe(1); // uma sessão vencida dá o mesmo erro: não desiste cedo
    await flushQueue({ water_log: denied });
    expect(queueSize()).toBe(0);
    await flushQueue(executors); // continua guardado e sobe se o acesso voltar
    expect(net.calls.at(-1).row.amount_ml).toBe(500);
  });

  const rejected = async () => { throw Object.assign(new Error('check'), { code: '23514' }); };

  it('depois de três recusas deixa de contar como pendente, sem ser apagado', async () => {
    enqueue('water_log', water(-1));
    for (let i = 0; i < 2; i++) await flushQueue({ water_log: rejected });
    expect(queueSize()).toBe(1);
    const res = await flushQueue({ water_log: rejected });
    expect(res.remaining).toBe(0);
    expect(queueSize()).toBe(0);
    expect(JSON.parse(localStorage.getItem('pendingSyncQueue'))).toHaveLength(1);
  });

  it('um valor novo volta a contar e é enviado', async () => {
    enqueue('water_log', water(-1));
    for (let i = 0; i < 3; i++) await flushQueue({ water_log: rejected });
    enqueue('water_log', water(300));
    expect(queueSize()).toBe(1);
    await flushQueue(executors);
    expect(net.calls.at(-1).row.amount_ml).toBe(300);
    expect(queueSize()).toBe(0);
  });

  it('falha de rede nunca marca o item como recusado', async () => {
    enqueue('water_log', water(500));
    net.online = false;
    for (let i = 0; i < 6; i++) await flushQueue(executors);
    expect(queueSize()).toBe(1);
  });
});
