// Handlers dos envios em massa (manual e agendado). Um envio errado não tem
// volta: o foco é quem recebe. Os aparelhos são tokens do app sem o secret do
// FCM, então nada sai de verdade.
import { assert, assertEquals } from 'jsr:@std/assert@1';
import { handlerTest, loadHandler, on, reply, runHandler } from './handlerHarness.ts';

const CALLER = '00000000-0000-0000-0000-00000000000a';
const ANA = '00000000-0000-0000-0000-00000000000b';
const BIA = '00000000-0000-0000-0000-00000000000c';

const manual = await loadHandler(() => import('../admin-broadcast/index.ts'));
const scheduled = await loadHandler(() => import('../send-scheduled-broadcast/index.ts'));

const account = (id: string) => ({
  id, email: `${id.slice(-1)}@teste.com`, email_confirmed_at: '2026-01-01T00:00:00Z',
  created_at: '2026-01-01T00:00:00Z', user_metadata: {},
});

type World = { canSend?: boolean; targets?: string[] | null; members?: string[] };

function respond({ canSend = true, targets = null, members = [] }: World) {
  return (c: { method: string; path: string; query: string }) => {
    if (c.path === '/auth/v1/user') return reply({ id: CALLER, email: 'admin@teste.com' });
    if (c.path === '/rest/v1/rpc/is_admin') return reply(true);
    if (c.path === '/rest/v1/rpc/admin_can') return reply(canSend);
    if (c.path === '/auth/v1/admin/users') return reply({ users: [account(ANA), account(BIA)] });
    if (c.path.startsWith('/auth/v1/admin/users/')) return reply(account(c.path.split('/').pop()!));
    if (c.path === '/rest/v1/ambassadors') return reply(members.map((user_id) => ({ user_id })));
    if (c.path === '/rest/v1/push_subscriptions') {
      return reply([ANA, BIA].filter((id) => !c.query.includes('user_id=in.') || c.query.includes(id))
        .map((id) => ({ user_id: id, endpoint: `fcm:${id}`, p256dh: '', auth: '' })));
    }
    if (c.path === '/rest/v1/profiles') return reply([]);
    if (c.path === '/rest/v1/scheduled_broadcasts') {
      if (c.method === 'GET') return reply([{ id: 'ag1', title: 'Oi', body: 'Texto', target_user_ids: targets, created_by: CALLER }]);
      return reply([{ id: 'ag1' }]);
    }
    return reply([]);
  };
}

type Calls = Awaited<ReturnType<typeof runHandler>>['calls'];
// Quem recebeu o aviso na caixa do app.
const inbox = (calls: Calls) =>
  on(calls, 'POST', '/rest/v1/user_notifications').flatMap((c) => (c.body as unknown as { user_id: string }[]).map((r) => r.user_id));

const send = (body: Record<string, unknown>, world: World = {}) =>
  runHandler(manual, { title: 'Oi', body: 'Texto', ...body }, respond(world));

handlerTest('admin-broadcast: sem a área Notificações, nada sai', async () => {
  const r = await send({}, { canSend: false });
  assertEquals(r.status, 403);
  assertEquals(inbox(r.calls), []);
});

handlerTest('admin-broadcast: lista vazia ou malformada não vira envio para todos', async () => {
  for (const targetUserIds of [[], ANA, {}]) {
    const r = await send({ targetUserIds, email: 'aviso' });
    assertEquals(r.status, 400, JSON.stringify(targetUserIds));
    assertEquals(on(r.calls, 'GET', '/rest/v1/push_subscriptions'), []);
    assertEquals(inbox(r.calls), []);
  }
});

handlerTest('admin-broadcast: resposta por e-mail exige destinatário', async () => {
  for (const body of [{ email: 'resposta' }, { email: 'resposta', audience: 'embaixadores' }]) {
    const r = await send(body, { members: [ANA] });
    assertEquals(r.status, 400, JSON.stringify(body));
    assertEquals(inbox(r.calls), []);
  }
});

handlerTest('admin-broadcast: com a lista, só ela recebe', async () => {
  const r = await send({ targetUserIds: [ANA], email: 'aviso' });
  assertEquals(r.status, 200);
  assertEquals(inbox(r.calls), [ANA]);
  assertEquals(r.data.targetCount, 1);
  assertEquals(r.data.emailTargetCount, 1);
});

handlerTest('admin-broadcast: sem a lista, vai para todos e fica na auditoria', async () => {
  const r = await send({});
  assertEquals(r.status, 200);
  assertEquals(inbox(r.calls), [ANA, BIA]);
  assertEquals(on(r.calls, 'POST', '/rest/v1/admin_audit_log')[0].body?.action, 'broadcastPush');
});

handlerTest('admin-broadcast: grupo sem ninguém ativo não vira envio para todos', async () => {
  const r = await send({ audience: 'embaixadores' });
  assertEquals(r.status, 400);
  assertEquals(inbox(r.calls), []);
});

handlerTest('send-scheduled-broadcast: coluna nula é todos, lista vazia é ninguém', async () => {
  for (const [targets, expected] of [[null, [ANA, BIA]], [[BIA], [BIA]], [[], []]] as [string[] | null, string[]][]) {
    const r = await runHandler(scheduled, {}, respond({ targets }));
    assertEquals(r.status, 200);
    assertEquals(inbox(r.calls), expected, JSON.stringify(targets));
    assert(on(r.calls, 'PATCH', '/rest/v1/scheduled_broadcasts').length > 0);
  }
});
