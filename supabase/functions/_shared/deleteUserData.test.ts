// Regressão do bug corrigido em delete-account/index.ts: a lista de tabelas
// apagadas quando um usuário exclui a própria conta precisa ser IDÊNTICA à
// usada por admin-users/index.ts (ação deleteUser) — daí as duas chamarem
// esta mesma função em vez de manter listas próprias que podem divergir.
import { assert, assertEquals } from 'jsr:@std/assert@1';
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { deleteUserData } from './deleteUserData.ts';

// deno-lint-ignore no-explicit-any
type FakeChain = {
  select: () => FakeChain;
  eq: (column?: string) => FakeChain;
  in: () => FakeChain;
  order: () => FakeChain;
  range: () => FakeChain;
  delete: () => FakeChain;
  update: () => FakeChain;
  then: (resolve: (v: { data: any; error: any }) => void, reject?: (e: any) => void) => Promise<void>;
};

// Mesma forma pras duas coisas que deleteUserData faz em cada tabela:
// select().eq() (lista) ou delete().eq()/delete().in() (ignora o resultado,
// só olha error) — sempre awaited direto, então só precisa ser "thenable".
// deno-lint-ignore no-explicit-any
function makeChain(result: { data: any; error: any }, onEq?: (column: string) => void): FakeChain {
  const chain: FakeChain = {
    select: () => chain,
    eq: (column?: string) => { if (column) onEq?.(column); return chain; },
    in: () => chain,
    order: () => chain,
    range: () => chain,
    delete: () => chain,
    update: () => chain,
    then: (resolve, reject) => Promise.resolve(result).then(resolve, reject),
  };
  return chain;
}

type FakeAdminOpts = {
  workouts?: { id: string }[];
  plans?: { id: string }[];
  days?: { id: string }[];
  files?: { name: string }[];
  // run-photos: pasta de cada corrida -> arquivos dela
  runPhotos?: Record<string, { name: string }[]>;
};

function makeFakeAdmin(opts: FakeAdminOpts = {}) {
  const calledTables: string[] = [];
  const eqCalls: string[] = [];
  let removedPaths: string[] = [];
  const removedRunPaths: string[] = [];
  const rpcCalls: [string, unknown][] = [];

  const admin = {
    rpc(name: string, args: unknown) {
      rpcCalls.push([name, args]);
      return Promise.resolve({ data: 0, error: null });
    },
    from(table: string) {
      calledTables.push(table);
      const onEq = (column: string) => eqCalls.push(`${table}.${column}`);
      if (table === 'workouts') return makeChain({ data: opts.workouts ?? [], error: null });
      if (table === 'workout_plans') return makeChain({ data: opts.plans ?? [], error: null });
      if (table === 'plan_days') return makeChain({ data: opts.days ?? [], error: null });
      return makeChain({ data: null, error: null }, onEq);
    },
    storage: {
      from(bucket: string) {
        if (bucket === 'run-photos') {
          return {
            list: (prefix: string) => {
              const folders = opts.runPhotos ?? {};
              const [, folder] = prefix.split('/');
              return Promise.resolve({ data: folder ? (folders[folder] ?? []) : Object.keys(folders).map((name) => ({ name })), error: null });
            },
            // deno-lint-ignore no-explicit-any
            remove: (paths: string[]) => { removedRunPaths.push(...paths); return Promise.resolve({ data: null as any, error: null }); },
          };
        }
        return {
          list: (_prefix: string) => Promise.resolve({ data: opts.files ?? [], error: null }),
          // deno-lint-ignore no-explicit-any
          remove: (paths: string[]) => { removedPaths = paths; return Promise.resolve({ data: null as any, error: null }); },
        };
      },
    },
  };

  return { admin, calledTables, eqCalls, rpcCalls, getRemovedPaths: () => removedPaths, getRemovedRunPaths: () => removedRunPaths };
}

const DIRECT_TABLES = [
  'progress_photos', 'water_logs', 'protein_logs', 'nutrition_foods', 'nutrition_plans', 'nutrition_entries', 'weight_logs', 'achievements', 'push_subscriptions', 'exercise_discomfort',
  'run_photos', 'segment_efforts', 'segments', 'body_measurements', 'daily_checkins', 'challenge_members', 'feed_reactions', 'feed_events', 'friend_profiles',
  'friendships', 'feedback', 'user_notifications', 'notification_log', 'client_errors', 'admin_user_notes',
  'appointment_reminder_log', 'trainer_charge_reminder_log', 'trainer_appointments', 'trainer_charges', 'trainer_alert_log', 'trainer_messages', 'trainer_notes',
  'trainer_goals', 'trainer_clients', 'trainer_templates', 'trainer_quick_replies', 'trainer_scheduled_messages', 'trainer_settings', 'trainer_invites', 'trainers',
];

Deno.test('deleteUserData apaga de todas as tabelas diretas, incluindo exercise_discomfort', async () => {
  const { admin, calledTables } = makeFakeAdmin();

  await deleteUserData(admin as unknown as SupabaseClient, 'user-1');

  for (const table of DIRECT_TABLES) {
    assert(calledTables.includes(table), `esperava chamada a .from('${table}')`);
  }
  assert(calledTables.includes('profiles'), 'esperava apagar o profile também');
});

Deno.test('deleteUserData apaga workouts/plans mesmo sem filhos, e pula exercise_sets/exercise_logs/plan_exercises quando não há ids', async () => {
  const { admin, calledTables } = makeFakeAdmin({ workouts: [], plans: [] });

  await deleteUserData(admin as unknown as SupabaseClient, 'user-1');

  assertEquals(calledTables.includes('exercise_sets'), false);
  assertEquals(calledTables.includes('exercise_logs'), false);
  assertEquals(calledTables.includes('plan_exercises'), false);
  assert(calledTables.includes('workouts'));
  assert(calledTables.includes('workout_plans'));
});

Deno.test('deleteUserData apaga exercise_sets/exercise_logs/plan_exercises quando há workouts e planos', async () => {
  const { admin, calledTables } = makeFakeAdmin({
    workouts: [{ id: 'w1' }, { id: 'w2' }],
    plans: [{ id: 'p1' }],
    days: [{ id: 'd1' }],
  });

  await deleteUserData(admin as unknown as SupabaseClient, 'user-1');

  assert(calledTables.includes('exercise_sets'));
  assert(calledTables.includes('exercise_logs'));
  assert(calledTables.includes('plan_days'));
  assert(calledTables.includes('plan_exercises'));
});

Deno.test('deleteUserData remove do storage as fotos de progresso existentes, com o path prefixado pelo userId', async () => {
  const { admin, getRemovedPaths } = makeFakeAdmin({ files: [{ name: 'a.jpg' }, { name: 'b.jpg' }] });

  await deleteUserData(admin as unknown as SupabaseClient, 'user-42');

  assertEquals(getRemovedPaths(), ['user-42/a.jpg', 'user-42/b.jpg']);
});

Deno.test('deleteUserData remove as fotos de corrida (uma pasta por corrida) do bucket run-photos', async () => {
  const { admin, getRemovedRunPaths } = makeFakeAdmin({ runPhotos: { 'run-1': [{ name: 'a.jpg' }], 'run-2': [{ name: 'b.jpg' }, { name: 'c.jpg' }] } });

  await deleteUserData(admin as unknown as SupabaseClient, 'user-42');

  assertEquals(getRemovedRunPaths(), ['user-42/run-1/a.jpg', 'user-42/run-2/b.jpg', 'user-42/run-2/c.jpg']);
});

Deno.test('deleteUserData não tenta remover do storage quando não há fotos', async () => {
  const { admin, getRemovedPaths } = makeFakeAdmin({ files: [] });

  await deleteUserData(admin as unknown as SupabaseClient, 'user-42');

  assertEquals(getRemovedPaths(), []);
});

Deno.test('deleteUserData propaga o erro e para a execução se uma exclusão falhar', async () => {
  const admin = {
    from(table: string) {
      if (table === 'workouts') return makeChain({ data: [], error: null });
      if (table === 'workout_plans') return makeChain({ data: [], error: null });
      if (table === 'progress_photos') return makeChain({ data: null, error: new Error('falha simulada') });
      return makeChain({ data: null, error: null });
    },
    storage: { from: () => ({ list: () => Promise.resolve({ data: [], error: null }) }) },
  };

  let threw = false;
  try {
    await deleteUserData(admin as unknown as SupabaseClient, 'user-1');
  } catch {
    threw = true;
  }
  assert(threw, 'esperava que o erro em progress_photos interrompesse deleteUserData');
});

Deno.test('deleteUserData limpa as duas pontas de quem é aluno e personal (e friendships)', async () => {
  const { admin, eqCalls } = makeFakeAdmin();

  await deleteUserData(admin as unknown as SupabaseClient, 'user-1');

  for (const key of [
    'trainer_clients.client_id', 'trainer_clients.trainer_id',
    'trainer_messages.client_id', 'trainer_messages.trainer_id',
    'trainer_appointments.client_id', 'trainer_appointments.trainer_id',
    'trainer_charges.client_id', 'trainer_charges.trainer_id',
    'friendships.requester_id', 'friendships.addressee_id',
    'appointment_reminder_log.recipient', 'trainers.user_id',
  ]) {
    assert(eqCalls.includes(key), `esperava delete por ${key}`);
  }
});

Deno.test('deleteUserData limpa o conteúdo do log de auditoria sobre o usuário', async () => {
  const { admin, calledTables, eqCalls } = makeFakeAdmin();

  await deleteUserData(admin as unknown as SupabaseClient, 'user-1');

  assert(calledTables.includes('admin_audit_log'));
  assert(eqCalls.includes('admin_audit_log.target_user_id'));
});

Deno.test('deleteUserData preserva os lotes de importação (prova do aceite, 12 meses)', async () => {
  const { admin, calledTables } = makeFakeAdmin();

  await deleteUserData(admin as unknown as SupabaseClient, 'user-1');

  assertEquals(calledTables.includes('trainer_invite_batches'), false);
});

Deno.test('deleteUserData apaga os convites de personal feitos para o e-mail da pessoa', async () => {
  const { admin, rpcCalls } = makeFakeAdmin();

  await deleteUserData(admin as unknown as SupabaseClient, 'user-1');

  assertEquals(rpcCalls, [['ops_forget_trainer_invites', { p_user: 'user-1' }]]);
});

// Storage que pagina como o de verdade: 100 por vez, se não pedirem outro limite.
Deno.test('deleteUserData apaga mais de 100 arquivos por pasta, inclusive a foto de perfil', async () => {
  const many = Array.from({ length: 250 }, (_, i) => ({ name: `${String(i).padStart(3, '0')}.jpg` }));
  const removed: Record<string, string[]> = {};
  const { admin } = makeFakeAdmin();
  admin.storage.from = ((bucket: string) => ({
    list: (prefix: string, opts?: { limit?: number; offset?: number }) => {
      const all = bucket === 'run-photos' ? (prefix.includes('/') ? [{ name: 'f.jpg' }] : many) : many;
      const offset = opts?.offset ?? 0;
      return Promise.resolve({ data: all.slice(offset, offset + (opts?.limit ?? 100)), error: null });
    },
    remove: (paths: string[]) => {
      (removed[bucket] ??= []).push(...paths);
      return Promise.resolve({ data: null, error: null });
    },
  })) as unknown as typeof admin.storage.from;

  await deleteUserData(admin as unknown as SupabaseClient, 'u');

  assertEquals(removed['progress-photos'].length, 250);
  assertEquals(removed['avatars'].length, 250);
  assertEquals(removed['run-photos'].length, 250);
});
