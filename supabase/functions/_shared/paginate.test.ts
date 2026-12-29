import { assertEquals } from 'jsr:@std/assert@1';
import { fetchAll, fetchAllIn, IDS_PER_QUERY, PAGE_SIZE } from './paginate.ts';

const rows = Array.from({ length: PAGE_SIZE * 2 + 7 }, (_, i) => i);
const slice = (list: number[], from: number, to: number) => Promise.resolve({ data: list.slice(from, to + 1), error: null });

Deno.test('fetchAll junta todas as páginas', async () => {
  const { data } = await fetchAll<number>((from, to) => slice(rows, from, to));
  assertEquals(data, rows);
});

Deno.test('fetchAll devolve o erro em vez de uma lista pela metade', async () => {
  const { data, error } = await fetchAll<number>((from, to) =>
    from === 0 ? slice(rows, from, to) : Promise.resolve({ data: null, error: { message: 'caiu' } }));
  assertEquals(data, null);
  assertEquals(error?.message, 'caiu');
});

Deno.test('fetchAllIn divide os ids e pagina cada parte', async () => {
  const ids = Array.from({ length: IDS_PER_QUERY * 2 + 1 }, (_, i) => i);
  const sizes: number[] = [];
  const { data } = await fetchAllIn<number, number>(ids, (chunk, from, to) => {
    sizes.push(chunk.length);
    return slice(chunk, from, to);
  });
  assertEquals(data, ids);
  assertEquals(sizes, [IDS_PER_QUERY, IDS_PER_QUERY, 1]);
});
