import { bookedPush, canceledPush, chargePush } from './trainerPush.ts';
import { assertEquals } from 'jsr:@std/assert@1';
import { defaultMessageTitle, pickRecipients, previewText, replyTitle } from './trainerPush.ts';

Deno.test('previewText achata espaços e corta com reticências', () => {
  assertEquals(previewText('  oi\n\n  tudo   bem? '), 'oi tudo bem?');
  assertEquals(previewText('a'.repeat(200), 10), 'aaaaaaaaa…');
});

Deno.test('pickRecipients só aceita alunos ativos do personal', () => {
  const active = ['a', 'b', 'c'];
  assertEquals(pickRecipients(['a', 'x', 'c', 'a', 7], active), ['a', 'c']);
});

Deno.test('pickRecipients sem lista pedida usa todos os ativos', () => {
  assertEquals(pickRecipients(undefined, ['a', 'b']), ['a', 'b']);
  assertEquals(pickRecipients([], ['a', 'b']), ['a', 'b']);
  assertEquals(pickRecipients(['z'], ['a', 'b']), []);
});

Deno.test('títulos por idioma', () => {
  assertEquals(replyTitle('Ana'), 'Resposta de Ana');
  assertEquals(replyTitle('Ana', 'en'), 'Reply from Ana');
  assertEquals(defaultMessageTitle(), 'Recado do seu personal');
  assertEquals(defaultMessageTitle('en'), 'Message from your trainer');
});

Deno.test('textos do push do personal saem dos registros, no idioma do aluno', () => {
  const aula = { client_id: 'a', starts_at: '2027-01-11T21:30:00Z', place: 'Praça' };
  assertEquals(bookedPush([aula]).title, 'Aula marcada');
  assertEquals(bookedPush([aula, { ...aula, starts_at: '2027-01-18T21:30:00Z' }]).body.startsWith('2 aulas, toda semana'), true);
  assertEquals(canceledPush(aula, 'en').title, 'Class canceled');
  const charge = chargePush([
    { client_id: 'a', description: 'Mensalidade (2/2)', amount_cents: 15000, due_date: '2027-03-10' },
    { client_id: 'a', description: 'Mensalidade (1/2)', amount_cents: 15000, due_date: '2027-02-10' },
  ]);
  assertEquals(charge.body.replace(/\u00a0/g, ' '), 'Mensalidade: R$ 150,00, vence em 10/02.');
});
