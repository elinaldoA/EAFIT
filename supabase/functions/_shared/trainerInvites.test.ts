import { assert, assertEquals, assertStringIncludes } from 'jsr:@std/assert@1';
import {
  INVITE_DAILY_SEND_CAP, inviteOptoutLinks, inviteOptoutToken, inviteSendWindowOpen, sanitizeInviteName,
  trainerInviteEmail, verifyInviteOptoutToken,
} from './trainerInvites.ts';
import { renderEmail } from './emailLayout.ts';
import cases from './trainerInviteCases.json' with { type: 'json' };

Deno.test('paridade: sanitizeInviteName segue os casos compartilhados com o SQL e o front', () => {
  for (const c of cases.names) assertEquals(sanitizeInviteName(c.in), c.out, `nome: ${JSON.stringify(c.in)}`);
  assertEquals(sanitizeInviteName('a'.repeat(100)), 'a'.repeat(60));
  assertEquals(sanitizeInviteName(null), '');
});

Deno.test('janela de envio: só em horário comercial de Brasília', () => {
  assertEquals([7, 8, 19, 20].map(inviteSendWindowOpen), [false, true, true, false]);
  assert(INVITE_DAILY_SEND_CAP < 500);
});

Deno.test('e-mail de convite: quem convida, autorização, descadastro e nada de saúde', () => {
  for (const lang of ['pt', 'en'] as const) {
    const c = trainerInviteEmail({ lang, trainerName: 'Carlos Lima', studentName: 'Ana Souza', code: 'P1A2B3', unsubscribeUrl: 'https://x/u' });
    assertStringIncludes(c.subject, 'Carlos Lima');
    assertStringIncludes(c.paragraphs[0], 'Ana');
    assertEquals(c.cta?.url, 'https://eafit.com.br/app/?personal=P1A2B3');
    assertEquals(c.unsubscribeUrl, 'https://x/u');
    assert(!/grátis|gratuito|de graça|free/i.test(JSON.stringify(c)), 'sem promessa de gratuidade');
    assert(!/peso|saúde|lesão|weight|health|injur/i.test(JSON.stringify(c)), 'sem dado de saúde');
    const rendered = renderEmail(lang, c, { natal: false });
    assertStringIncludes(rendered.html, 'https://x/u');
  }
});

Deno.test('e-mail de convite: nome do aluno malicioso não vira link nem fórmula; sem nome, sem saudação', () => {
  const c = trainerInviteEmail({ lang: 'pt', trainerName: '=Ana', studentName: 'http://evil.com/x', code: 'P1A2B3', unsubscribeUrl: 'https://x/u' });
  assert(!JSON.stringify(c).includes('evil.com'));
  assert(!c.subject.includes('='));
  const none = trainerInviteEmail({ lang: 'en', trainerName: '', studentName: null, code: 'P1A2B3', unsubscribeUrl: 'https://x/u' });
  assertStringIncludes(none.paragraphs[0], 'A personal trainer');
});

Deno.test('descadastro: código assinado só vale para o hash e a finalidade corretos', async () => {
  const hash = 'b'.repeat(64);
  const token = await inviteOptoutToken(hash, 'segredo');
  assertEquals(await verifyInviteOptoutToken(token, 'segredo'), hash);
  assertEquals(await verifyInviteOptoutToken(token, 'outro'), null);
  assertEquals(await verifyInviteOptoutToken(`${hash}.${'0'.repeat(64)}`, 'segredo'), null);
  assertEquals(await verifyInviteOptoutToken(`nao-hash.${'0'.repeat(64)}`, 'segredo'), null);
  assertEquals(await verifyInviteOptoutToken(undefined, 'segredo'), null);
  const links = inviteOptoutLinks(token, 'https://p.supabase.co');
  assertStringIncludes(links.oneClick, '/functions/v1/trainer-invite-optout?t=');
  assertStringIncludes(links.page, '?convite-descadastro=');
});
