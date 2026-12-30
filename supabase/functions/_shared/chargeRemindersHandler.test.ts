// Handler do lembrete de cobrança (cron): o aviso só é marcado como enviado se
// chegou a um aparelho, e nada sai fora do horário.
import { assertEquals } from 'jsr:@std/assert@1';
import { enableFakeFcm, fcmReply, handlerTest, loadHandler, on, pushed, reply, runHandler, type Call } from './handlerHarness.ts';

const ANA = '00000000-0000-0000-0000-00000000000b';
const PERSONAL = '00000000-0000-0000-0000-00000000000a';

await enableFakeFcm();
const handler = await loadHandler(() => import('../send-charge-reminders/index.ts'));

// O handler decide pelo relógio: fixa o "agora".
async function at<T>(iso: string, run: () => Promise<T>): Promise<T> {
  const Real = Date;
  globalThis.Date = class extends Real {
    constructor(...args: unknown[]) {
      // deno-lint-ignore no-explicit-any
      super(...((args.length ? args : [iso]) as [any]));
    }
  } as DateConstructor;
  try {
    return await run();
  } finally {
    globalThis.Date = Real;
  }
}
const MEIO_DIA = '2027-01-10T15:00:00Z'; // 12h em São Paulo
const MADRUGADA = '2027-01-10T06:00:00Z'; // 3h

const charge = (cr_charge: string, cr_role: 'client' | 'trainer', cr_user: string, cr_kind: string) =>
  ({ cr_charge, cr_role, cr_user, cr_kind, cr_other: 'Caio', cr_desc: 'Mensalidade', cr_cents: 10000, cr_due: '2027-01-10' });

const ROWS = [
  charge('c1', 'client', ANA, 'due_today'),
  charge('c2', 'trainer', PERSONAL, 'late'),
  charge('c3', 'trainer', PERSONAL, 'late'),
];

const respond = ({ devices = [ANA, PERSONAL] as string[], fcmDown = false } = {}) => (c: Call) => {
  if (fcmDown && c.path.endsWith('messages:send')) return reply({ error: {} }, 500);
  const fcm = fcmReply(c);
  if (fcm) return fcm;
  if (c.path === '/rest/v1/rpc/trainer_charge_candidates') return reply(ROWS);
  if (c.path === '/rest/v1/push_subscriptions') return reply(devices.map((id) => ({ user_id: id, endpoint: `fcm:${id}`, p256dh: '', auth: '' })));
  if (c.path.startsWith('/auth/v1/admin/users/')) return reply({ id: c.path.split('/').pop(), user_metadata: {} });
  return reply([]);
};

const logged = (calls: Call[]) =>
  on(calls, 'POST', '/rest/v1/trainer_charge_reminder_log')
    .flatMap((c) => (c.body as unknown as { charge_id: string }[]).map((r) => r.charge_id));

handlerTest('send-charge-reminders: uma por cobrança ao aluno, uma só ao personal', async () => {
  const r = await at(MEIO_DIA, () => runHandler(handler, {}, respond()));
  assertEquals(r.status, 200);
  assertEquals(pushed(r.calls).map((p) => p.token), [ANA, PERSONAL]);
  assertEquals(logged(r.calls), ['c1', 'c2', 'c3']);
});

handlerTest('send-charge-reminders: sem aparelho ou com envio falhando, não marca como enviado', async () => {
  const semAparelho = await at(MEIO_DIA, () => runHandler(handler, {}, respond({ devices: [ANA] })));
  assertEquals(logged(semAparelho.calls), ['c1']);

  const falhou = await at(MEIO_DIA, () => runHandler(handler, {}, respond({ fcmDown: true })));
  assertEquals(logged(falhou.calls), []);
});

handlerTest('send-charge-reminders: fora do horário não consulta nem envia', async () => {
  const r = await at(MADRUGADA, () => runHandler(handler, {}, respond()));
  assertEquals(on(r.calls, 'POST', '/rest/v1/rpc/trainer_charge_candidates'), []);
  assertEquals(pushed(r.calls), []);
});
