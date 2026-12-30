// Handler de delete-account (a própria pessoa excluindo a conta). Quais tabelas
// são limpas é coberto em deleteUserData.test.ts; aqui o foco é a ordem e o que
// acontece quando um passo falha, porque não há como desfazer.
import { assert, assertEquals } from 'jsr:@std/assert@1';
import { handlerTest, loadHandler, on, reply, runHandler } from './handlerHarness.ts';

const ME = '00000000-0000-0000-0000-00000000000a';
const OTHER = '00000000-0000-0000-0000-00000000000b';
const AUTH_DELETE = `/auth/v1/admin/users/${ME}`;

// Token com o horário do login nesta sessão (claim amr); o getUser é simulado.
const tokenLoggedAt = (ageSec: number) =>
  `h.${btoa(JSON.stringify({ amr: [{ method: 'password', timestamp: Math.floor(Date.now() / 1000) - ageSec }] }))}.s`;

const handler = await loadHandler(() => import('../delete-account/index.ts'));

type World = { loggedIn?: boolean; superadmins?: string[]; failOn?: string[] };

async function call(
  { loggedIn = true, superadmins = [OTHER], failOn = [] }: World = {}, body: unknown = undefined,
  token = tokenLoggedAt(60), method = 'POST',
) {
  return await runHandler(handler, body, (c) => {
    if (failOn.includes(`${c.method} ${c.path}`)) return reply({ message: 'falhou', msg: 'falhou' }, 400);
    if (c.path === '/auth/v1/user') {
      return loggedIn
        ? reply({ id: ME, email: 'eu@teste.com', created_at: '2026-01-01T00:00:00Z', user_metadata: { nome: 'Eu' } })
        : reply({ msg: 'no' }, 401);
    }
    if (c.path === '/rest/v1/profiles' && c.method === 'GET') return reply(superadmins.map((id) => ({ id })));
    return reply([]);
  }, method, token);
}

const deletions = (calls: Awaited<ReturnType<typeof call>>['calls']) => calls.filter((c) => c.method === 'DELETE');

handlerTest('delete-account: sem sessão, nada é apagado', async () => {
  const r = await call({ loggedIn: false });
  assertEquals(r.status, 401);
  assertEquals(deletions(r.calls), []);
});

handlerTest('delete-account: o último superadmin não se exclui', async () => {
  const r = await call({ superadmins: [ME] });
  assertEquals(r.status, 403);
  assertEquals(deletions(r.calls), []);
});

handlerTest('delete-account: sem conseguir conferir o superadmin, nada é apagado', async () => {
  const r = await call({ failOn: ['GET /rest/v1/profiles'] });
  assertEquals(r.status, 500);
  assertEquals(deletions(r.calls), []);
});

handlerTest('delete-account: apaga só a conta de quem chamou, dados antes do login', async () => {
  // O id vem da sessão: um alvo no corpo do pedido é ignorado.
  const r = await call({}, { targetUserId: OTHER });
  assertEquals(r.status, 200);
  const order = r.calls.map((c) => `${c.method} ${c.path}`);
  assert(order.indexOf('DELETE /rest/v1/profiles') < order.indexOf(`DELETE ${AUTH_DELETE}`));
  assert(r.calls.every((c) => !c.path.includes(OTHER) && !c.query.includes(OTHER)));
  assertEquals(on(r.calls, 'POST', '/rest/v1/account_deletions')[0].body?.source, 'self');
  // Sem os secrets do Gmail o envio é pulado, mas fica registrado.
  assertEquals(on(r.calls, 'POST', '/rest/v1/email_log')[0].body, { kind: 'exclusao', status: 'skipped' });
});

handlerTest('delete-account: se a limpeza falha, o login fica para tentar de novo', async () => {
  const r = await call({ failOn: ['DELETE /rest/v1/workouts'] });
  assertEquals(r.status, 500);
  assertEquals(on(r.calls, 'DELETE', AUTH_DELETE), []);
  assertEquals(on(r.calls, 'POST', '/rest/v1/account_deletions'), []);
  assertEquals(on(r.calls, 'POST', '/rest/v1/email_log'), []);
});

handlerTest('delete-account: se o login não é excluído, não confirma a exclusão', async () => {
  const r = await call({ failOn: [`DELETE ${AUTH_DELETE}`] });
  assertEquals(r.status, 500);
  assertEquals(on(r.calls, 'POST', '/rest/v1/account_deletions'), []);
  assertEquals(on(r.calls, 'POST', '/rest/v1/email_log'), []);
});

handlerTest('delete-account: falha no registro estatístico não vira erro', async () => {
  const r = await call({ failOn: ['POST /rest/v1/account_deletions'] });
  assertEquals(r.status, 200);
});

handlerTest('delete-account: só POST', async () => {
  const r = await call({}, undefined, tokenLoggedAt(60), 'GET');
  assertEquals(r.status, 405);
  assertEquals(r.calls, []);
});

handlerTest('delete-account: sessão sem login recente não apaga nada', async () => {
  for (const token of [tokenLoggedAt(16 * 60), 'token', `h.${btoa('{}')}.s`]) {
    const r = await call({}, undefined, token);
    assertEquals(r.status, 403);
    assertEquals(r.data.code, 'reauth_required');
    assertEquals(deletions(r.calls), []);
  }
});
