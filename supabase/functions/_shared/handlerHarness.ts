// Apoio aos testes de handler: captura o que a função passa ao Deno.serve e
// simula o Supabase no fetch. Não precisa de permissão no `deno test`.
export const URL_BASE = 'http://supabase.teste';

export type Call = { method: string; path: string; query: string; body: Record<string, unknown> | null };
export type Handler = (req: Request) => Promise<Response>;
export type Responder = (call: Call, req: Request) => Response;

const ENV: Record<string, string> = {
  SUPABASE_URL: URL_BASE, SUPABASE_ANON_KEY: 'anon', SUPABASE_SERVICE_ROLE_KEY: 'service',
  CRON_SECRET: 'cron', MARKETING_TOKEN_KEY: 'chave-de-teste',
  // Só o formato precisa ser válido: nenhum teste envia web push.
  VAPID_PUBLIC_KEY: `B${'A'.repeat(86)}`, VAPID_PRIVATE_KEY: 'A'.repeat(43),
};

export const reply = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });

// As funções leem variáveis na carga e durante a requisição (ex.: e-mail).
async function withEnv<T>(run: () => Promise<T>): Promise<T> {
  const realGet = Deno.env.get;
  Deno.env.get = (name: string) => ENV[name];
  try {
    return await run();
  } finally {
    Deno.env.get = realGet;
  }
}

// Recebe o import pronto: caminho montado em variável exigiria --allow-read.
export async function loadHandler(load: () => Promise<unknown>): Promise<Handler> {
  const realServe = Deno.serve;
  let handler: Handler | undefined;
  // deno-lint-ignore no-explicit-any
  (Deno as any).serve = (h: Handler) => { handler = h; };
  try {
    await withEnv(load);
  } finally {
    // deno-lint-ignore no-explicit-any
    (Deno as any).serve = realServe;
  }
  if (!handler) throw new Error('o módulo não chamou Deno.serve');
  return handler;
}

export async function runHandler(handler: Handler, body: unknown, respond: Responder, method = 'POST') {
  const calls: Call[] = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (input: string | URL | Request, init?: RequestInit) => {
    const req = new Request(input, init);
    const url = new URL(req.url);
    const text = await req.text();
    const call = { method: req.method, path: url.pathname, query: decodeURIComponent(url.search), body: text ? JSON.parse(text) : null };
    calls.push(call);
    return respond(call, req);
  };
  try {
    const res = await withEnv(() => handler(new Request(`${URL_BASE}/functions/v1/f`, {
      method,
      headers: { Authorization: 'Bearer token', 'x-cron-secret': 'cron' },
      body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
    })));
    const raw = await res.text();
    return { status: res.status, data: raw.startsWith('{') ? JSON.parse(raw) : raw, calls };
  } finally {
    globalThis.fetch = realFetch;
  }
}

export const on = (calls: Call[], method: string, path: string) => calls.filter((c) => c.method === method && c.path === path);

// O cliente de auth do supabase-js deixa timers ligados.
export const handlerTest = (name: string, fn: () => Promise<void>) =>
  Deno.test({ name, fn, sanitizeOps: false, sanitizeResources: false });
