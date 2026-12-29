// Handler de admin-users de ponta a ponta: a requisição entra pelo Deno.serve e
// o Supabase é simulado no fetch. As regras de permissão têm testes próprios em
// adminGuard.test.ts; aqui o foco é o que o handler faz com elas.
import { assert, assertEquals } from 'jsr:@std/assert@1';

const URL_BASE = 'http://supabase.teste';
const CALLER = '00000000-0000-0000-0000-00000000000a';
const TARGET = '00000000-0000-0000-0000-00000000000b';

type Call = { method: string; path: string; body: Record<string, unknown> | null };
type World = {
  loggedIn: boolean;
  isAdmin: boolean;
  canUsers: boolean;
  canAdmins: boolean;
  recentMfa: boolean;
  targetIsAdmin: boolean;
  /** "MÉTODO /caminho" que deve falhar */
  failOn: string[];
};

async function loadHandler(): Promise<(req: Request) => Promise<Response>> {
  const env: Record<string, string> = { SUPABASE_URL: URL_BASE, SUPABASE_ANON_KEY: 'anon', SUPABASE_SERVICE_ROLE_KEY: 'service' };
  const realGet = Deno.env.get;
  const realServe = Deno.serve;
  let handler: ((req: Request) => Promise<Response>) | undefined;
  Deno.env.get = (name: string) => env[name];
  // deno-lint-ignore no-explicit-any
  (Deno as any).serve = (h: (req: Request) => Promise<Response>) => { handler = h; };
  try {
    await import('../admin-users/index.ts');
  } finally {
    Deno.env.get = realGet;
    // deno-lint-ignore no-explicit-any
    (Deno as any).serve = realServe;
  }
  return handler!;
}

const handler = await loadHandler();

async function call(body: unknown, over: Partial<World> = {}) {
  const world: World = {
    loggedIn: true, isAdmin: true, canUsers: true, canAdmins: false, recentMfa: false,
    targetIsAdmin: false, failOn: [], ...over,
  };
  const calls: Call[] = [];
  const realFetch = globalThis.fetch;
  const reply = (data: unknown, status = 200) =>
    new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });

  globalThis.fetch = async (input: string | URL | Request, init?: RequestInit) => {
    const req = new Request(input, init);
    const path = new URL(req.url).pathname;
    const text = await req.text();
    const sent = text ? JSON.parse(text) : null;
    calls.push({ method: req.method, path, body: sent });

    if (world.failOn.includes(`${req.method} ${path}`)) return reply({ message: 'falhou', msg: 'falhou' }, 400);

    const user = { id: TARGET, email: 'aluno@teste.com', created_at: '2026-01-01T00:00:00Z', user_metadata: { nome: 'Aluno' } };
    if (path === '/auth/v1/user') {
      return world.loggedIn ? reply({ id: CALLER, email: 'admin@teste.com' }) : reply({ msg: 'no' }, 401);
    }
    if (path === '/auth/v1/admin/generate_link') return reply({ ...user, action_link: 'http://link' });
    if (path.startsWith('/auth/v1/admin/users/')) return reply(user);
    if (path === '/rest/v1/rpc/is_admin') return reply(world.isAdmin);
    if (path === '/rest/v1/rpc/recent_mfa') return reply(world.recentMfa);
    if (path === '/rest/v1/rpc/admin_can') return reply(sent.area === 'users' ? world.canUsers : world.canAdmins);
    if (path === '/rest/v1/profiles' && req.method === 'GET') {
      const row = { is_admin: world.targetIsAdmin, email: user.email };
      return reply(req.headers.get('Accept')?.includes('pgrst.object') ? row : [row]);
    }
    if (path.startsWith('/storage/')) return reply([]);
    return reply([]);
  };

  try {
    const res = await handler(new Request(`${URL_BASE}/functions/v1/admin-users`, {
      method: 'POST',
      headers: { Authorization: 'Bearer token' },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    }));
    // Escritas e chamadas à API de admin: o que de fato mexe em alguma conta.
    const writes = calls.filter((c) =>
      c.path.startsWith('/auth/v1/admin/') || (c.method !== 'GET' && c.path.startsWith('/rest/v1/') && !/rpc\/(is_admin|admin_can|recent_mfa)$/.test(c.path)));
    return { status: res.status, data: await res.json(), calls, writes };
  } finally {
    globalThis.fetch = realFetch;
  }
}

const audits = (calls: Call[]) => calls.filter((c) => c.path === '/rest/v1/admin_audit_log' && c.method === 'POST').map((c) => c.body?.action);
const on = (calls: Call[], method: string, path: string) => calls.filter((c) => c.method === method && c.path === path);

// O cliente de auth do supabase-js deixa timers ligados.
const test = (name: string, fn: () => Promise<void>) =>
  Deno.test({ name: `admin-users: ${name}`, fn, sanitizeOps: false, sanitizeResources: false });

test('sem sessão, sem ser admin ou sem permissão, nada é alterado', async () => {
  const cases: [Partial<World>, string, number][] = [
    [{ loggedIn: false }, 'ban', 401],
    [{ isAdmin: false }, 'ban', 403],
    [{ canUsers: false }, 'ban', 403],
    [{ targetIsAdmin: true }, 'ban', 403],
    [{}, 'deleteUser', 403],
  ];
  for (const [world, action, status] of cases) {
    const r = await call({ action, targetUserId: TARGET }, world);
    assertEquals(r.status, status, action);
    assertEquals(r.writes, [], action);
  }
});

test('falha ao conferir a permissão recusa a ação', async () => {
  for (const failOn of ['POST /rest/v1/rpc/admin_can', 'POST /rest/v1/rpc/recent_mfa', 'GET /rest/v1/profiles']) {
    const r = await call({ action: 'ban', targetUserId: TARGET }, { failOn: [failOn] });
    assertEquals(r.status, 500, failOn);
    assertEquals(r.writes, [], failOn);
  }
});

test('corpo inválido, incompleto ou ação desconhecida dão 400', async () => {
  for (const body of ['não é json', { action: 'ban' }, { targetUserId: TARGET }, { action: 'outra', targetUserId: TARGET }]) {
    const r = await call(body);
    assertEquals(r.status, 400, JSON.stringify(body));
    assertEquals(r.writes, []);
  }
});

test('ban altera o login e registra na auditoria', async () => {
  const r = await call({ action: 'ban', targetUserId: TARGET });
  assertEquals(r.status, 200);
  assert(on(r.calls, 'PUT', `/auth/v1/admin/users/${TARGET}`)[0].body?.ban_duration);
  assertEquals(audits(r.calls), ['ban']);
});

test('ban que falha não vai para a auditoria', async () => {
  const r = await call({ action: 'ban', targetUserId: TARGET }, { failOn: [`PUT /auth/v1/admin/users/${TARGET}`] });
  assertEquals(r.status, 500);
  assertEquals(audits(r.calls), []);
});

test('deleteUser apaga os dados antes do login e registra', async () => {
  const r = await call({ action: 'deleteUser', targetUserId: TARGET }, { recentMfa: true });
  assertEquals(r.status, 200);
  const order = r.calls.map((c) => `${c.method} ${c.path}`);
  assert(order.indexOf('DELETE /rest/v1/profiles') < order.indexOf(`DELETE /auth/v1/admin/users/${TARGET}`));
  assertEquals(on(r.calls, 'POST', '/rest/v1/account_deletions').length, 1);
  assertEquals(audits(r.calls), ['deleteUser']);
});

test('deleteUser mantém o login se a limpeza dos dados falhar', async () => {
  const r = await call({ action: 'deleteUser', targetUserId: TARGET }, { recentMfa: true, failOn: ['DELETE /rest/v1/workouts'] });
  assertEquals(r.status, 500);
  assertEquals(on(r.calls, 'DELETE', `/auth/v1/admin/users/${TARGET}`), []);
  assertEquals(on(r.calls, 'POST', '/rest/v1/account_deletions'), []);
  assertEquals(audits(r.calls), []);
});

test('updateProfile troca o e-mail no login e no perfil', async () => {
  const r = await call({ action: 'updateProfile', targetUserId: TARGET, email: ' Novo@Teste.com ', fields: { nome: 'Outro' } });
  assertEquals(r.status, 200);
  assertEquals(on(r.calls, 'PUT', `/auth/v1/admin/users/${TARGET}`)[0].body, {
    user_metadata: { nome: 'Outro' }, email: 'novo@teste.com', email_confirm: true,
  });
  assertEquals(on(r.calls, 'PATCH', '/rest/v1/profiles')[0].body, { email: 'novo@teste.com' });
});

test('updateProfile com e-mail inválido não altera nada', async () => {
  const r = await call({ action: 'updateProfile', targetUserId: TARGET, email: 'sem-arroba' });
  assertEquals(r.status, 400);
  assertEquals(on(r.calls, 'PUT', `/auth/v1/admin/users/${TARGET}`), []);
});

test('updateProfile avisa quando o e-mail do perfil não é gravado', async () => {
  const r = await call({ action: 'updateProfile', targetUserId: TARGET, email: 'novo@teste.com' }, { failOn: ['PATCH /rest/v1/profiles'] });
  assertEquals(r.status, 500);
  assertEquals(r.data.error, 'falhou');
  // O login já mudou: a troca fica registrada mesmo assim.
  assertEquals(audits(r.calls), ['updateProfile']);
});

test('updateProfile com o e-mail que o login já tem acerta o perfil', async () => {
  const r = await call({ action: 'updateProfile', targetUserId: TARGET, email: 'aluno@teste.com' });
  assertEquals(r.status, 200);
  assertEquals(on(r.calls, 'PATCH', '/rest/v1/profiles')[0].body, { email: 'aluno@teste.com' });
});

