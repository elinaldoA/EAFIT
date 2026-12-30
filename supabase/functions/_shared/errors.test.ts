import { assertEquals } from 'jsr:@std/assert@1';
import { errorText, GENERIC_ERROR, PublicError, publicMessage, redact } from './errors.ts';

Deno.test('redact apaga tokens e segredos', () => {
  assertEquals(redact('GET https://g/x?access_token=abc123&a=1 client_secret=zz'), 'GET https://g/x?access_token=***&a=1 client_secret=***');
  assertEquals(redact('Authorization: Bearer abcdefghij.klm'), 'Authorization: Bearer ***');
  assertEquals(redact(`token EAAB${'x'.repeat(30)} fim`), 'token *** fim');
  assertEquals(redact('{"access_token":"abc"}'), '{"access_token":"***"}');
  assertEquals(redact('A rede recusou (código 190)'), 'A rede recusou (código 190)');
});

Deno.test('só PublicError volta para o cliente', () => {
  assertEquals(publicMessage(new PublicError('Escreva a resposta.')), 'Escreva a resposta.');
  assertEquals(publicMessage(new Error('relation "x" does not exist')), GENERIC_ERROR);
  assertEquals(publicMessage({ message: 'duplicate key' }), GENERIC_ERROR);
  assertEquals(errorText({ message: 'duplicate key' }), 'duplicate key');
});
