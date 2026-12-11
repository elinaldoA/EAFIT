import { assertEquals } from 'jsr:@std/assert@1';
import { breathReminderAt, breathText, sleepLogReminderAt, sleepLogText, sleepReminderAt, sleepText, windDownTime } from './wellbeingReminders.ts';

Deno.test('descanso: 30 min antes da hora de dormir, atravessando a meia-noite', () => {
  assertEquals(sleepReminderAt({}), '22:30');
  assertEquals(sleepReminderAt({ sleepBedAt: '00:15' }), '23:45');
  assertEquals(sleepReminderAt({ sleepBedAt: 'lixo' }), '22:30');
  assertEquals(windDownTime('7:05'), '06:35');
});

Deno.test('respiração: horário da conta ou 21:30', () => {
  assertEquals(breathReminderAt({}), '21:30');
  assertEquals(breathReminderAt({ breathAt: '07:00' }), '07:00');
  assertEquals(breathReminderAt({ breathAt: '25:00' }), '21:30');
});

Deno.test('registro do sono: hora de acordar da conta ou 07:00', () => {
  assertEquals(sleepLogReminderAt({}), '07:00');
  assertEquals(sleepLogReminderAt({ sleepWakeAt: '6:15' }), '06:15');
  assertEquals(sleepLogReminderAt({ sleepWakeAt: 'lixo' }), '07:00');
  assertEquals(sleepLogText('pt').title, '🌅 Bom dia! Como foi a sua noite?');
});

Deno.test('textos em pt e en', () => {
  assertEquals(sleepText('pt').title, '😴 Hora de descansar');
  assertEquals(breathText('en').title, '🧘 Time to breathe');
});
