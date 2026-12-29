// O banco devolve no máximo 1000 linhas por consulta (max_rows) e corta o resto
// sem avisar. Quem precisa de tudo busca em páginas.
export const PAGE_SIZE = 500;
// Filtros `.in()` vão na URL: ids demais estouram o tamanho dela.
export const IDS_PER_QUERY = 100;

type Result<T> = { data: T[] | null; error: { message: string } | null };

export function chunks<T>(list: T[], size = IDS_PER_QUERY): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

// A consulta precisa ter ordem estável (ex.: .order('id')) e usar .range(from, to).
export async function fetchAll<T>(page: (from: number, to: number) => PromiseLike<Result<T>>): Promise<Result<T>> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await page(from, from + PAGE_SIZE - 1);
    if (error) return { data: null, error };
    rows.push(...(data ?? []));
    if ((data?.length ?? 0) < PAGE_SIZE) return { data: rows, error: null };
  }
}

export async function fetchAllIn<T, I>(ids: I[], page: (chunk: I[], from: number, to: number) => PromiseLike<Result<T>>): Promise<Result<T>> {
  const rows: T[] = [];
  for (const chunk of chunks(ids)) {
    const { data, error } = await fetchAll<T>((from, to) => page(chunk, from, to));
    if (error) return { data: null, error };
    rows.push(...data!);
  }
  return { data: rows, error: null };
}
