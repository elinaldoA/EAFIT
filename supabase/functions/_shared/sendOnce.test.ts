import { assertEquals, assertRejects } from 'jsr:@std/assert@1';
import { sendOnce } from './sendOnce.ts';

function fakeDb(insertError: { code: string; message: string } | null = null) {
  const claims = new Set<string>();
  const db = {
    from: () => ({
      insert: (row: { key: string; user_id: string }) => {
        const id = `${row.key}|${row.user_id}`;
        if (insertError) return Promise.resolve({ error: insertError });
        if (claims.has(id)) return Promise.resolve({ error: { code: '23505', message: 'duplicate' } });
        claims.add(id);
        return Promise.resolve({ error: null });
      },
      delete: () => ({
        eq: (_: string, key: string) => ({
          eq: (_c: string, userId: string) => {
            claims.delete(`${key}|${userId}`);
            return Promise.resolve({ error: null });
          },
        }),
      }),
    }),
  };
  // deno-lint-ignore no-explicit-any
  return { db: db as any, claims };
}

Deno.test('duas execuções ao mesmo tempo mandam uma vez só', async () => {
  const { db } = fakeDb();
  let calls = 0;
  const send = () => { calls++; return Promise.resolve(true); };
  const results = await Promise.all([sendOnce(db, 'k', 'u', send), sendOnce(db, 'k', 'u', send)]);
  assertEquals(results, ['sent', 'taken']);
  assertEquals(calls, 1);
});

Deno.test('envio que falha solta a reserva', async () => {
  const { db, claims } = fakeDb();
  assertEquals(await sendOnce(db, 'k', 'u', () => Promise.resolve(false)), 'failed');
  await assertRejects(() => sendOnce(db, 'k', 'u', () => Promise.reject(new Error('smtp'))));
  assertEquals(claims.size, 0);
  assertEquals(await sendOnce(db, 'k', 'u', () => Promise.resolve(true)), 'sent');
});

Deno.test('sem conseguir reservar, não manda', async () => {
  const { db } = fakeDb({ code: '42P01', message: 'tabela ausente' });
  let calls = 0;
  assertEquals(await sendOnce(db, 'k', 'u', () => { calls++; return Promise.resolve(true); }), 'failed');
  assertEquals(calls, 0);
});
