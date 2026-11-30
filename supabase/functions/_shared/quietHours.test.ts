import { assertEquals } from 'jsr:@std/assert@1';
import { isQuietHour, readQuiet } from './quietHours.ts';

Deno.test('sem faixa, ou faixa torta, nada é silenciado', () => {
  assertEquals(readQuiet({}), null);
  assertEquals(readQuiet({ quietFrom: 22 }), null);
  assertEquals(readQuiet({ quietFrom: 8, quietTo: 8 }), null);
  assertEquals(readQuiet({ quietFrom: 25, quietTo: 3 }), null);
  assertEquals(isQuietHour(null, 3), false);
});

Deno.test('faixa que atravessa a meia-noite: a hora final não entra', () => {
  const q = readQuiet({ quietFrom: 22, quietTo: 7 });
  assertEquals(isQuietHour(q, 22), true);
  assertEquals(isQuietHour(q, 3), true);
  assertEquals(isQuietHour(q, 6), true);
  assertEquals(isQuietHour(q, 7), false);
  assertEquals(isQuietHour(q, 12), false);
});

Deno.test('faixa no mesmo dia', () => {
  const q = readQuiet({ quietFrom: 13, quietTo: 15 });
  assertEquals(isQuietHour(q, 13), true);
  assertEquals(isQuietHour(q, 14), true);
  assertEquals(isQuietHour(q, 15), false);
});
