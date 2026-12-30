// Apoio aos testes de handler: captura o que a função passa ao Deno.serve e
// simula o Supabase no fetch. Não precisa de permissão no `deno test`.
export const URL_BASE = 'http://supabase.teste';

export type Call = { method: string; path: string; query: string; body: Record<string, unknown> | null };
export type Handler = (req: Request) => Promise<Response>;
export type Responder = (call: Call, req: Request) => Response;

// Teste que precisa de outra variável acrescenta aqui antes de carregar o handler.
export const ENV: Record<string, string> = {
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

// O pedido de token do Google vai como formulário, não JSON.
function parseBody(text: string) {
  if (!text) return null;
  try { return JSON.parse(text); } catch { return null; }
}

export async function runHandler(handler: Handler, body: unknown, respond: Responder, method = 'POST', token = 'token') {
  const calls: Call[] = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (input: string | URL | Request, init?: RequestInit) => {
    const req = new Request(input, init);
    const url = new URL(req.url);
    const text = await req.text();
    const call = { method: req.method, path: url.pathname, query: decodeURIComponent(url.search), body: parseBody(text) };
    calls.push(call);
    return respond(call, req);
  };
  try {
    const res = await withEnv(() => handler(new Request(`${URL_BASE}/functions/v1/f`, {
      method,
      headers: { Authorization: `Bearer ${token}`, 'x-cron-secret': 'cron' },
      body: body === undefined || method === 'GET' ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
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

// Liga o FCM com uma chave gerada na hora, para o teste ver quem recebe cada
// push (nada sai: o fetch é simulado). Chame antes dos testes.
export async function enableFakeFcm() {
  const { privateKey } = await crypto.subtle.generateKey(
    { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
    true, ['sign', 'verify'],
  );
  const der = new Uint8Array(await crypto.subtle.exportKey('pkcs8', privateKey));
  const pem = `-----BEGIN PRIVATE KEY-----\n${btoa(String.fromCharCode(...der))}\n-----END PRIVATE KEY-----`;
  ENV.FCM_SERVICE_ACCOUNT = JSON.stringify({ client_email: 'teste@teste', private_key: pem, project_id: 'p' });
}

// Resposta do Google às chamadas do FCM; null = a chamada não era dele.
export function fcmReply(call: Call): Response | null {
  if (call.path === '/token') return reply({ access_token: 'fcm-teste', expires_in: 3600 });
  if (call.path === '/v1/projects/p/messages:send') return reply({ name: 'ok' });
  return null;
}

export type Pushed = { token: string; title: string; body: string };
export const pushed = (calls: Call[]): Pushed[] =>
  on(calls, 'POST', '/v1/projects/p/messages:send').map((c) => {
    const m = c.body!.message as { token: string; notification: { title: string; body: string } };
    return { token: m.token, ...m.notification };
  });
