// Handlers dos push entre personal e aluno. O texto aparece no aparelho de outra
// pessoa: o foco é quem pode mandar e para quem sai.
import { assertEquals } from 'jsr:@std/assert@1';
import { enableFakeFcm, fcmReply, handlerTest, loadHandler, on, pushed, reply, runHandler, type Call } from './handlerHarness.ts';

const CALLER = '00000000-0000-0000-0000-00000000000a';
const ANA = '00000000-0000-0000-0000-00000000000b';
const BIA = '00000000-0000-0000-0000-00000000000c';

await enableFakeFcm();
const trainerPush = await loadHandler(() => import('../trainer-push/index.ts'));
const replyPush = await loadHandler(() => import('../reply-push/index.ts'));

type World = {
  isTrainer?: boolean;
  students?: string[];
  meta?: Record<string, unknown>;
  reply?: { trainer_id: string; body: string } | null;
  /** recado do personal ainda não enviado */
  message?: { body: string; kind: string } | null;
  appointment?: Record<string, unknown> | null;
  linked?: boolean;
};

function respond({
  isTrainer = true, students = [ANA], meta = {}, reply: answer = null, message = { body: 'Oi', kind: 'recado' },
  appointment = null, linked = true,
}: World) {
  // O banco só devolve cada registro uma vez: o update marca pushed_at.
  const claimed = new Set<string>();
  const once = (key: string, rows: unknown[]) => {
    if (claimed.has(key)) return reply([]);
    claimed.add(key);
    return reply(rows);
  };
  return (c: Call) => {
    const fcm = fcmReply(c);
    if (fcm) return fcm;
    if (c.path === '/auth/v1/user') return reply({ id: CALLER, email: 'quem@teste.com', user_metadata: { nome: 'Caio' } });
    if (c.path.startsWith('/auth/v1/admin/users/')) return reply({ id: c.path.split('/').pop(), user_metadata: meta });
    if (c.path === '/rest/v1/trainers') return reply(isTrainer ? [{ user_id: CALLER }] : []);
    if (c.path === '/rest/v1/trainer_clients') {
      if (c.query.includes('select=client_id')) return reply(students.map((client_id) => ({ client_id })));
      return reply(linked ? [{ trainer_id: ANA }] : []);
    }
    if (c.path === '/rest/v1/trainer_messages') {
      if (c.query.includes('sender=eq.client')) return once('reply', answer ? [{ ...answer, created_at: new Date().toISOString() }] : []);
      return once('message', message
        ? [ANA, BIA].filter((id) => c.query.includes(id)).map((client_id) => ({ ...message, client_id, created_at: new Date().toISOString() }))
        : []);
    }
    if (c.path === '/rest/v1/trainer_appointments') {
      if (c.method === 'GET') return reply(appointment ? [appointment] : []);
      if (c.query.includes('client_id=eq.')) return once('response', [{ id: 'aula1' }]);
      return reply([]);
    }
    if (c.path === '/rest/v1/push_subscriptions') {
      return reply([ANA, BIA].filter((id) => c.query.includes(id)).map((id) => ({ user_id: id, endpoint: `fcm:${id}`, p256dh: '', auth: '' })));
    }
    return reply([]);
  };
}

const tokens = (calls: Call[]) => pushed(calls).map((p) => p.token);

handlerTest('trainer-push: quem não é personal não manda nada', async () => {
  const r = await runHandler(trainerPush, { client_ids: [ANA], body: 'Oi' }, respond({ isTrainer: false }));
  assertEquals(r.status, 403);
  assertEquals(tokens(r.calls), []);
});

handlerTest('trainer-push: id que não é aluno ativo do personal fica de fora', async () => {
  const r = await runHandler(trainerPush, { client_ids: [ANA, BIA], body: 'Oi' }, respond({ students: [ANA] }));
  assertEquals(r.status, 200);
  assertEquals(tokens(r.calls), [ANA]);

  const fora = await runHandler(trainerPush, { client_ids: [BIA], body: 'Oi' }, respond({ students: [ANA] }));
  assertEquals(tokens(fora.calls), []);
});

handlerTest('trainer-push: aluno com notificações desligadas não recebe', async () => {
  const r = await runHandler(trainerPush, { client_ids: [ANA], body: 'Oi' }, respond({ meta: { notifyLevel: 'none' } }));
  assertEquals(r.status, 200);
  assertEquals(tokens(r.calls), []);
});

handlerTest('trainer-push: título e texto vêm do banco, nunca do pedido', async () => {
  const r = await runHandler(trainerPush, { client_ids: [ANA], title: 'Falso', body: 'forjado' }, respond({ message: { body: 'Treino novo', kind: 'treino' } }));
  assertEquals(pushed(r.calls), [{ token: ANA, title: 'Novo treino do seu personal', body: 'Treino novo' }]);
});

handlerTest('trainer-push: sem nada gravado agora, ou repetindo a chamada, nada sai', async () => {
  const world = respond({});
  assertEquals(tokens((await runHandler(trainerPush, { client_ids: [ANA], body: 'Oi' }, world)).calls), [ANA]);
  assertEquals(tokens((await runHandler(trainerPush, { client_ids: [ANA], body: 'Oi' }, world)).calls), []);
  const vazio = await runHandler(trainerPush, { client_ids: [ANA], body: 'Oi' }, respond({ message: null }));
  assertEquals(tokens(vazio.calls), []);
});

handlerTest('reply-push: a mesma resposta não é enviada duas vezes', async () => {
  const world = respond({ reply: { trainer_id: ANA, body: 'Fechado!' } });
  assertEquals(tokens((await runHandler(replyPush, {}, world)).calls), [ANA]);
  assertEquals(tokens((await runHandler(replyPush, {}, world)).calls), []);
});

handlerTest('reply-push: texto e destino vêm do banco, não do pedido', async () => {
  const r = await runHandler(replyPush, { trainer_id: BIA, body: 'forjado' }, respond({ reply: { trainer_id: ANA, body: 'Fechado!' } }));
  assertEquals(pushed(r.calls), [{ token: ANA, title: 'Resposta de Caio', body: 'Fechado!' }]);
});

handlerTest('reply-push: sem resposta recente ou sem vínculo ativo, nada sai', async () => {
  for (const world of [{ reply: null }, { reply: { trainer_id: ANA, body: 'Oi' }, linked: false }]) {
    const r = await runHandler(replyPush, {}, respond(world));
    assertEquals(r.status, 200);
    assertEquals(tokens(r.calls), []);
  }
});

handlerTest('reply-push: aula só avisa se o aluno respondeu há pouco', async () => {
  const appt = (ageMs: number, status = 'confirmed') => ({
    trainer_id: ANA, status, starts_at: '2027-01-10T13:00:00Z', responded_at: new Date(Date.now() - ageMs).toISOString(),
  });
  const agora = await runHandler(replyPush, { appointment_id: 'aula1' }, respond({ appointment: appt(0) }));
  assertEquals(tokens(agora.calls), [ANA]);
  // a aula é procurada só entre as do próprio aluno
  assertEquals(on(agora.calls, 'GET', '/rest/v1/trainer_appointments')[0].query.includes(`client_id=eq.${CALLER}`), true);

  for (const appointment of [appt(10 * 60_000), appt(0, 'scheduled'), null]) {
    const r = await runHandler(replyPush, { appointment_id: 'aula1' }, respond({ appointment }));
    assertEquals(tokens(r.calls), []);
  }
});
