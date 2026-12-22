import { assertEquals, assertStringIncludes } from 'jsr:@std/assert@1';
import {
  ADMIN_EMAIL_SUBJECT, TRAINER_REQUESTS_URL, adminRequestsEmail, adminRequestsPush, splitCandidates,
  userDecidedPush, userPushDecision, type TrainerRequestCandidate,
} from './trainerRequestAlerts.ts';

const row = (o: Partial<TrainerRequestCandidate>): TrainerRequestCandidate => ({
  rc_target: 'admin', rc_id: 'r1', rc_created_at: '2027-04-18T10:00:00Z', rc_user_id: null, rc_status: 'pendente', ...o,
});

Deno.test('splitCandidates separa pedidos novos dos decididos e ignora linhas inválidas', () => {
  const out = splitCandidates([
    row({ rc_id: 'a' }),
    row({ rc_id: 'b', rc_target: 'user', rc_user_id: 'u1', rc_status: 'aprovado' }),
    row({ rc_id: 'c', rc_target: 'user', rc_user_id: 'u2', rc_status: 'recusado' }),
    row({ rc_id: 'd', rc_target: 'user', rc_user_id: null, rc_status: 'aprovado' }),
    row({ rc_id: 'e', rc_target: 'user', rc_user_id: 'u3', rc_status: 'pendente' }),
    row({ rc_id: 'f', rc_target: 'outro' }),
  ]);
  assertEquals(out.adminIds, ['a']);
  assertEquals(out.userRows, [{ id: 'b', userId: 'u1', status: 'aprovado' }, { id: 'c', userId: 'u2', status: 'recusado' }]);
  assertEquals(splitCandidates(null), { adminIds: [], userRows: [] });
});

Deno.test('e-mail aos admins: assunto fixo, só contagem e link', () => {
  const one = adminRequestsEmail(1);
  const many = adminRequestsEmail(4);
  assertEquals(one.subject, ADMIN_EMAIL_SUBJECT);
  assertEquals(many.subject, ADMIN_EMAIL_SUBJECT);
  assertStringIncludes(one.paragraphs[0], '1 pedido');
  assertStringIncludes(many.paragraphs[0], '4 pedidos');
  assertEquals(many.cta?.url, TRAINER_REQUESTS_URL);
  assertStringIncludes(TRAINER_REQUESTS_URL, '#/verificacao-cref');
});

Deno.test('push aos admins: tag única e link para a verificação', () => {
  const p = adminRequestsPush(3);
  assertEquals(p.tag, 'admin-trainer-requests');
  assertEquals(p.url, TRAINER_REQUESTS_URL);
  assertStringIncludes(p.body, '3 pedidos');
  assertStringIncludes(adminRequestsPush(1).body, '1 pedido');
});

Deno.test('push ao usuário é genérico (sem motivo) e segue o idioma', () => {
  const pt = userDecidedPush('pt', 'abc');
  const en = userDecidedPush('en', 'abc');
  assertEquals(pt.title, 'Seu pedido de personal foi analisado');
  assertEquals(en.title, 'Your trainer request was reviewed');
  assertEquals(pt.tag, 'trainer-request-abc');
  assertEquals(userDecidedPush('pt', 'x').tag === pt.tag, false);
});

Deno.test('push ao usuário respeita nível da central e horário silencioso', () => {
  assertEquals(userPushDecision('all', null, 10), 'send');
  assertEquals(userPushDecision(undefined, null, 10), 'send');
  assertEquals(userPushDecision('none', null, 10), 'skip');
  assertEquals(userPushDecision('basic', null, 10), 'skip');
  assertEquals(userPushDecision('all', { from: 22, to: 7 }, 23), 'quiet');
  assertEquals(userPushDecision('all', { from: 22, to: 7 }, 7), 'send');
  assertEquals(userPushDecision('none', { from: 22, to: 7 }, 23), 'skip');
});
