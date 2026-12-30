// Handler de admin-users de ponta a ponta: a requisição entra pelo Deno.serve e
// o Supabase é simulado no fetch. As regras de permissão têm testes próprios em
// adminGuard.test.ts; aqui o foco é o que o handler faz com elas.
import { assert, assertEquals } from 'jsr:@std/assert@1';
import { handlerTest, loadHandler, on, reply, runHandler } from './handlerHarness.ts';

const CALLER = '00000000-0000-0000-0000-00000000000a';
const TARGET = '00000000-0000-0000-0000-00000000000b';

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

const handler = await loadHandler(() => import('../admin-users/index.ts'));

async function call(body: unknown, over: Partial<World> = {}) {
  const world: World = {
    loggedIn: true, isAdmin: true, canUsers: true, canAdmins: false, recentMfa: false,
    targetIsAdmin: false, failOn: [], ...over,
  };
  const r = await runHandler(handler, body, (c, req) => {
    if (world.failOn.includes(`${c.method} ${c.path}`)) return reply({ message: 'falhou', msg: 'falhou' }, 400);

    const user = { id: TARGET, email: 'aluno@teste.com', created_at: '2026-01-01T00:00:00Z', user_metadata: { nome: 'Aluno' } };
    if (c.path === '/auth/v1/user') {
      return world.loggedIn ? reply({ id: CALLER, email: 'admin@teste.com' }) : reply({ msg: 'no' }, 401);
    }
    if (c.path === '/auth/v1/admin/generate_link') return reply({ ...user, action_link: 'http://link' });
    if (c.path.startsWith('/auth/v1/admin/users/')) return reply(user);
    if (c.path === '/rest/v1/rpc/is_admin') return reply(world.isAdmin);
    if (c.path === '/rest/v1/rpc/recent_mfa') return reply(world.recentMfa);
    if (c.path === '/rest/v1/rpc/admin_can') return reply(c.body?.area === 'users' ? world.canUsers : world.canAdmins);
    if (c.path === '/rest/v1/profiles' && c.method === 'GET') {
      const row = { is_admin: world.targetIsAdmin, email: user.email };
      return reply(req.headers.get('Accept')?.includes('pgrst.object') ? row : [row]);
    }
    return reply([]);
  });
  // Escritas e chamadas à API de admin: o que de fato mexe em alguma conta.
  const writes = r.calls.filter((c) =>
    c.path.startsWith('/auth/v1/admin/') || (c.method !== 'GET' && c.path.startsWith('/rest/v1/') && !/rpc\/(is_admin|admin_can|recent_mfa)$/.test(c.path)));
  return { ...r, writes };
}

const audits = (calls: Awaited<ReturnType<typeof call>>['calls']) =>
  calls.filter((c) => c.path === '/rest/v1/admin_audit_log' && c.method === 'POST').map((c) => c.body?.action);

handlerTest('admin-users: sem sessão, sem ser admin ou sem permissão, nada é alterado', async () => {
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

handlerTest('admin-users: falha ao conferir a permissão recusa a ação', async () => {
  for (const failOn of ['POST /rest/v1/rpc/admin_can', 'POST /rest/v1/rpc/recent_mfa', 'GET /rest/v1/profiles']) {
    const r = await call({ action: 'ban', targetUserId: TARGET }, { failOn: [failOn] });
    assertEquals(r.status, 500, failOn);
    assertEquals(r.writes, [], failOn);
  }
});

handlerTest('admin-users: corpo inválido, incompleto ou ação desconhecida dão 400', async () => {
  for (const body of ['não é json', { action: 'ban' }, { targetUserId: TARGET }, { action: 'outra', targetUserId: TARGET }]) {
    const r = await call(body);
    assertEquals(r.status, 400, JSON.stringify(body));
    assertEquals(r.writes, []);
  }
});

handlerTest('admin-users: ban altera o login e registra na auditoria', async () => {
  const r = await call({ action: 'ban', targetUserId: TARGET });
  assertEquals(r.status, 200);
  assert(on(r.calls, 'PUT', `/auth/v1/admin/users/${TARGET}`)[0].body?.ban_duration);
  assertEquals(audits(r.calls), ['ban']);
});

handlerTest('admin-users: ban que falha não vai para a auditoria', async () => {
  const r = await call({ action: 'ban', targetUserId: TARGET }, { failOn: [`PUT /auth/v1/admin/users/${TARGET}`] });
  assertEquals(r.status, 500);
  assertEquals(audits(r.calls), []);
});

handlerTest('admin-users: deleteUser apaga os dados antes do login e registra', async () => {
  const r = await call({ action: 'deleteUser', targetUserId: TARGET }, { recentMfa: true });
  assertEquals(r.status, 200);
  const order = r.calls.map((c) => `${c.method} ${c.path}`);
  assert(order.indexOf('DELETE /rest/v1/profiles') < order.indexOf(`DELETE /auth/v1/admin/users/${TARGET}`));
  assertEquals(on(r.calls, 'POST', '/rest/v1/account_deletions').length, 1);
  assertEquals(audits(r.calls), ['deleteUser']);
});

handlerTest('admin-users: deleteUser mantém o login se a limpeza dos dados falhar', async () => {
  const r = await call({ action: 'deleteUser', targetUserId: TARGET }, { recentMfa: true, failOn: ['DELETE /rest/v1/workouts'] });
  assertEquals(r.status, 500);
  assertEquals(on(r.calls, 'DELETE', `/auth/v1/admin/users/${TARGET}`), []);
  assertEquals(on(r.calls, 'POST', '/rest/v1/account_deletions'), []);
  assertEquals(audits(r.calls), []);
});

handlerTest('admin-users: updateProfile troca o e-mail no login e no perfil', async () => {
  const r = await call({ action: 'updateProfile', targetUserId: TARGET, email: ' Novo@Teste.com ', fields: { nome: 'Outro' } }, { recentMfa: true });
  assertEquals(r.status, 200);
  assertEquals(on(r.calls, 'PUT', `/auth/v1/admin/users/${TARGET}`)[0].body, {
    user_metadata: { nome: 'Outro' }, email: 'novo@teste.com', email_confirm: true,
  });
  assertEquals(on(r.calls, 'PATCH', '/rest/v1/profiles')[0].body, { email: 'novo@teste.com' });
});

handlerTest('admin-users: updateProfile com e-mail inválido não altera nada', async () => {
  const r = await call({ action: 'updateProfile', targetUserId: TARGET, email: 'sem-arroba' }, { recentMfa: true });
  assertEquals(r.status, 400);
  assertEquals(on(r.calls, 'PUT', `/auth/v1/admin/users/${TARGET}`), []);
});

handlerTest('admin-users: updateProfile avisa quando o e-mail do perfil não é gravado', async () => {
  const r = await call({ action: 'updateProfile', targetUserId: TARGET, email: 'novo@teste.com' }, { recentMfa: true, failOn: ['PATCH /rest/v1/profiles'] });
  assertEquals(r.status, 500);
  // O texto do banco não volta para o cliente.
  assertEquals(r.data.error, 'Não foi possível concluir agora.');
  // O login já mudou: a troca fica registrada mesmo assim.
  assertEquals(audits(r.calls), ['updateProfile']);
});

handlerTest('admin-users: updateProfile com o e-mail que o login já tem acerta o perfil', async () => {
  const r = await call({ action: 'updateProfile', targetUserId: TARGET, email: 'aluno@teste.com' });
  assertEquals(r.status, 200);
  assertEquals(on(r.calls, 'PATCH', '/rest/v1/profiles')[0].body, { email: 'aluno@teste.com' });
});


handlerTest('admin-users: senha, confirmação e troca de e-mail pedem o código recente', async () => {
  for (const body of [{ action: 'resetPassword' }, { action: 'confirmUser' }, { action: 'updateProfile', email: 'novo@teste.com' }]) {
    const r = await call({ ...body, targetUserId: TARGET });
    assertEquals(r.status, 403, body.action);
    assert(String(r.data.error).startsWith('reauth_required'), body.action);
    assertEquals(on(r.calls, 'PUT', `/auth/v1/admin/users/${TARGET}`), [], body.action);
    assertEquals(on(r.calls, 'POST', '/auth/v1/recover'), [], body.action);
  }
});

handlerTest('admin-users: resetPassword manda o link ao titular e não o devolve', async () => {
  const r = await call({ action: 'resetPassword', targetUserId: TARGET }, { recentMfa: true });
  assertEquals(r.status, 200);
  assertEquals(r.data, { ok: true, emailSent: true });
  assertEquals(on(r.calls, 'POST', '/auth/v1/recover')[0].body?.email, 'aluno@teste.com');
  assertEquals(on(r.calls, 'POST', '/auth/v1/admin/generate_link'), []);
  assertEquals(audits(r.calls), ['resetPassword']);
});

handlerTest('admin-users: troca de e-mail avisa o endereço antigo', async () => {
  const r = await call({ action: 'updateProfile', targetUserId: TARGET, email: 'novo@teste.com' }, { recentMfa: true });
  assertEquals(r.status, 200);
  // Sem os secrets do Gmail o envio é pulado, mas fica registrado.
  assertEquals(on(r.calls, 'POST', '/rest/v1/email_log')[0].body, { kind: 'email-alterado', status: 'skipped' });
});
