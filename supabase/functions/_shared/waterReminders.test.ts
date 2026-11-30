import { assertEquals } from 'jsr:@std/assert@1';
import { readWaterPrefs, shouldRemindWater, waterTimesFor } from './waterReminders.ts';

Deno.test('sem preferências: os 7 horários de sempre e só avisa abaixo da meta', () => {
  const prefs = readWaterPrefs({});
  assertEquals(waterTimesFor(prefs).length, 7);
  assertEquals(shouldRemindWater('09:00', 0, 3000, prefs), true);
  assertEquals(shouldRemindWater('21:00', 3000, 3000, prefs), false);
});

Deno.test('janela: só os horários dentro de waterFrom e waterTo; janela torta é ignorada', () => {
  assertEquals(waterTimesFor(readWaterPrefs({ waterFrom: 10, waterTo: 18 })), ['11:00', '13:00', '15:00', '17:00']);
  assertEquals(waterTimesFor(readWaterPrefs({ waterFrom: 20, waterTo: 8 })).length, 7);
  assertEquals(waterTimesFor(readWaterPrefs({ waterFrom: 3 })).length, 7);
});

Deno.test('só se estiver atrás do ritmo', () => {
  const prefs = readWaterPrefs({ waterOnlyBehind: true });
  assertEquals(shouldRemindWater('13:00', 500, 3000, prefs), true);
  assertEquals(shouldRemindWater('13:00', 2000, 3000, prefs), false);
});
