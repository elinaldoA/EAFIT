import { assertEquals } from 'jsr:@std/assert@1';
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { loadSubscriptions } from './subscriptions.ts';

// Banco de mentira que filtra e pagina como o de verdade.
function fakeDb(rows: { user_id: string }[]) {
  const asked: (string[] | null)[] = [];
  const db = {
    from: () => ({
      select: () => {
        let ids: string[] | null = null;
        const chain = {
          in: (_column: string, values: string[]) => { ids = values; return chain; },
          order: () => chain,
          range: (from: number, to: number) => {
            asked.push(ids);
            const found = ids ? rows.filter((r) => ids!.includes(r.user_id)) : rows;
            return Promise.resolve({ data: found.slice(from, to + 1), error: null });
          },
        };
        return chain;
      },
    }),
  };
  return { db: db as unknown as SupabaseClient, asked };
}

const rows = Array.from({ length: 1300 }, (_, i) => ({ user_id: `u${i}` }));

Deno.test('loadSubscriptions traz mais de mil aparelhos', async () => {
  const { data } = await loadSubscriptions(fakeDb(rows).db, null);
  assertEquals(data?.length, 1300);
  const byIds = await loadSubscriptions(fakeDb(rows).db, rows.map((r) => r.user_id));
  assertEquals(byIds.data?.length, 1300);
});

Deno.test('loadSubscriptions não repete conta nem consulta lista vazia', async () => {
  const repeated = fakeDb(rows);
  assertEquals((await loadSubscriptions(repeated.db, ['u1', 'u1'])).data?.length, 1);
  const empty = fakeDb(rows);
  assertEquals((await loadSubscriptions(empty.db, [])).data, []);
  assertEquals(empty.asked, []);
});
