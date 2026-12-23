import { assert, assertEquals, assertStringIncludes } from 'jsr:@std/assert@1';
import {
  INVITE_DAILY_SEND_CAP, INVITE_ROUND_BUDGET_MS, inviteFailure, inviteOptoutLinks, inviteOptoutToken, inviteSendWindowOpen,
  readLimitedBody, runInviteRound, sanitizeInviteName, trainerInviteEmail, verifyInviteOptoutToken,
} from './trainerInvites.ts';
import type { FinishResult, SendFailure } from './trainerInvites.ts';
import { renderEmail } from './emailLayout.ts';
import cases from './trainerInviteCases.json' with { type: 'json' };

Deno.test('paridade: sanitizeInviteName segue os casos compartilhados com o SQL e o front', () => {
  for (const c of cases.names) assertEquals(sanitizeInviteName(c.in), c.out, `nome: ${JSON.stringify(c.in)}`);
  assertEquals(sanitizeInviteName('a'.repeat(100)), 'a'.repeat(40));
  assertEquals(sanitizeInviteName(null), '');
});

Deno.test('janela de envio: só em horário comercial de Brasília, 50 por dia', () => {
  assertEquals([7, 8, 19, 20].map(inviteSendWindowOpen), [false, true, true, false]);
  assertEquals(INVITE_DAILY_SEND_CAP, 50);
});

Deno.test('e-mail de convite: assunto fixo, transparência, descadastro e nada de saúde', () => {
  for (const lang of ['pt', 'en'] as const) {
    const c = trainerInviteEmail({ lang, trainerName: 'Carlos Lima', studentName: 'Ana Souza', code: 'P1A2B3', unsubscribeUrl: 'https://x/u' });
    assert(!c.subject.includes('Carlos'), 'assunto sem nome');
    assertStringIncludes(c.paragraphs[0], 'Ana');
    assertStringIncludes(c.paragraphs[1], 'Carlos Lima');
    for (const part of ['EAFIT App', 'LGPD', '30', 'contato.eafit@gmail.com', 'https://eafit.com.br/app/legal/privacidade.html']) {
      assertStringIncludes(c.footnote!, part);
    }
    assertStringIncludes(c.paragraphs.join(' '), lang === 'en' ? 'I do not know this trainer' : 'Não conheço este personal');
    assertEquals(c.cta?.url, 'https://eafit.com.br/app/?personal=P1A2B3');
    assertEquals(c.unsubscribeUrl, 'https://x/u');
    assert(!/grátis|gratuito|de graça|\bfree\b/i.test(JSON.stringify(c)), 'sem promessa de gratuidade');
    assert(!/peso|saúde|lesão|weight|health|injur/i.test(JSON.stringify(c)), 'sem dado de saúde');
    const rendered = renderEmail(lang, c, { natal: false });
    assertStringIncludes(rendered.html, 'https://x/u');
  }
});

Deno.test('e-mail de convite: nome malicioso não vira link; sem nome aprovado, "Seu personal"', () => {
  const c = trainerInviteEmail({ lang: 'pt', trainerName: '=Ana 11999999999', studentName: 'http://evil.com/x', code: 'P1A2B3', unsubscribeUrl: 'https://x/u' });
  assert(!JSON.stringify(c).includes('evil.com'));
  assert(!JSON.stringify(c).includes('11999999999'));
  const pt = trainerInviteEmail({ lang: 'pt', trainerName: null, studentName: null, code: 'P1A2B3', unsubscribeUrl: 'https://x/u' });
  assertStringIncludes(pt.paragraphs[0], 'Seu personal convidou você');
  const en = trainerInviteEmail({ lang: 'en', trainerName: '', studentName: null, code: 'P1A2B3', unsubscribeUrl: 'https://x/u' });
  assertStringIncludes(en.paragraphs[0], 'Your trainer invited you');
});

Deno.test('descadastro: código assinado leva o hash e o personal, e só vale com a chave certa', async () => {
  const hash = 'b'.repeat(64);
  const trainerId = '11111111-2222-3333-4444-555555555555';
  const token = await inviteOptoutToken(hash, trainerId, 'segredo');
  assertEquals(await verifyInviteOptoutToken(token, 'segredo'), { hash, trainerId });
  assertEquals(await verifyInviteOptoutToken(token, 'outro'), null);
  assertEquals(await verifyInviteOptoutToken(token.replace('1111', '9999'), 'segredo'), null);
  assertEquals(await verifyInviteOptoutToken(`${hash}~${trainerId}.${'0'.repeat(64)}`, 'segredo'), null);
  assertEquals(await verifyInviteOptoutToken(undefined, 'segredo'), null);
  const links = inviteOptoutLinks(token, 'https://p.supabase.co');
  assertStringIncludes(links.oneClick, '/functions/v1/trainer-invite-optout?t=');
  assertStringIncludes(links.page, '?convite-descadastro=');
});

Deno.test('descadastro: corpo acima do limite é recusado, com ou sem content-length', async () => {
  const post = (body: BodyInit) => new Request('https://x', { method: 'POST', body });
  assertEquals(await readLimitedBody(post('{"a":1}'), 4096), '{"a":1}');
  assertEquals(await readLimitedBody(post('x'.repeat(5000)), 4096), null);
  const stream = new ReadableStream({
    start(c) {
      c.enqueue(new Uint8Array(3000));
      c.enqueue(new Uint8Array(3000));
      c.close();
    },
  });
  assertEquals(await readLimitedBody(post(stream), 4096), null);
});

Deno.test('falha de envio: release só quando é certo que nada saiu', () => {
  assertEquals(inviteFailure({ code: 'EAUTH', command: 'AUTH PLAIN', responseCode: 535 }), { result: 'release', stop: true });
  assertEquals(inviteFailure({ code: 'EDNS', command: 'CONN' }), { result: 'release', stop: true });
});

Deno.test('falha de envio: resultado desconhecido conta como enviado e para a rodada', () => {
  const unknown: SendFailure[] = [
    { code: 'ETIMEDOUT', command: 'CONN' },
    { code: 'ESOCKET', command: 'CONN' },
    { code: 'ECONNECTION', command: 'CONN' },
    { code: 'ETIMEDOUT' },
    {},
  ];
  for (const f of unknown) assertEquals(inviteFailure(f), { result: 'sent', stop: true }, JSON.stringify(f));
});

Deno.test('falha de envio: failed só para 5xx no RCPT TO; recusa explícita do resto repete', () => {
  assertEquals(inviteFailure({ responseCode: 550, command: 'RCPT TO' }), { result: 'failed', stop: false });
  assertEquals(inviteFailure({ responseCode: 550, command: 'DATA' }), { result: 'retry', stop: true });
  assertEquals(inviteFailure({ responseCode: 550, command: 'MAIL FROM' }), { result: 'retry', stop: true });
  assertEquals(inviteFailure({ responseCode: 421, command: 'DATA' }), { result: 'retry', stop: true });
  assertEquals(inviteFailure({ responseCode: 450, command: 'RCPT TO' }), { result: 'retry', stop: true });
});

const item = (iv_id: string, iv_suppressed = false) => ({ iv_id, iv_suppressed });

function round(
  items: ReturnType<typeof item>[],
  failures: Record<string, SendFailure> = {},
  opts: { now?: () => number; startedAt?: number } = {},
) {
  const log: string[] = [];
  return runInviteRound(items, {
    send: (i) => {
      log.push(`send ${i.iv_id}`);
      return Promise.resolve(failures[i.iv_id] ?? null);
    },
    finish: (id: string, result: FinishResult) => {
      log.push(`${result} ${id}`);
      return Promise.resolve();
    },
    sleep: () => Promise.resolve(),
    ...opts,
  }).then((count) => ({ count, log }));
}

Deno.test('rodada: suprimido só é concluído depois do próximo envio real', async () => {
  const { count, log } = await round([item('a'), item('b', true), item('c'), item('d', true)]);
  assertEquals(log, ['send a', 'sent a', 'send c', 'sent c', 'sent b', 'sent d']);
  assertEquals(count, { sent: 4, failed: 0, released: 0 });
});

Deno.test('rodada: se parar, suprimidos retidos voltam à fila com o resto', async () => {
  const { log } = await round([item('a', true), item('b'), item('c', true), item('d')], { b: { responseCode: 421 } });
  assertEquals(log, ['send b', 'retry b', 'release a', 'release c', 'release d']);
});

Deno.test('rodada: resultado desconhecido não repete aquele e devolve os demais', async () => {
  const { log } = await round([item('a', true), item('b'), item('c')], { b: { code: 'ETIMEDOUT', command: 'CONN' } });
  assertEquals(log, ['send b', 'sent b', 'release a', 'release c']);
});

Deno.test('rodada: destinatário recusado não para os demais', async () => {
  const { log } = await round([item('s', true), item('a'), item('b')], { a: { responseCode: 550, command: 'RCPT TO' } });
  assertEquals(log, ['send a', 'failed a', 'send b', 'sent b', 'sent s']);
});

Deno.test('rodada: estourou o tempo desde o início da requisição, o resto volta à fila', async () => {
  const late = await round([item('a'), item('b', true)], {}, { now: () => INVITE_ROUND_BUDGET_MS, startedAt: 0 });
  assertEquals(late.log, ['release a', 'release b']);
  let t = 0;
  const { log } = await round([item('s', true), item('a'), item('b')], {}, {
    startedAt: 0,
    now: () => (t++ < 2 ? 0 : INVITE_ROUND_BUDGET_MS),
  });
  assertEquals(log, ['send a', 'sent a', 'sent s', 'release b']);
});
