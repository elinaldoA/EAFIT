import { assertEquals } from 'jsr:@std/assert@1';
import {
  incompleteKind, incompletePushDecision, incompletePushText, incompletePushWanted, incompleteStepFor,
} from './incompleteSignup.ts';

Deno.test('incompleteKind: sem confirmar = confirm; confirmado sem peso = profile; completo = null', () => {
  assertEquals(incompleteKind({ confirmed: false, meta: {} }), 'confirm');
  assertEquals(incompleteKind({ confirmed: false, meta: { peso: '70' } }), 'confirm');
  assertEquals(incompleteKind({ confirmed: true, meta: {} }), 'profile');
  assertEquals(incompleteKind({ confirmed: true, meta: { peso: '' } }), 'profile');
  assertEquals(incompleteKind({ confirmed: true, meta: { peso: '70' } }), null);
  assertEquals(incompleteKind({ confirmed: true, meta: { peso: 70 } }), null);
});

Deno.test('incompleteStepFor: passos no 1º, 3º e 7º dia, com intervalo mínimo de 2 dias', () => {
  assertEquals(incompleteStepFor('2026-12-10', '2026-12-10', []), null);
  assertEquals(incompleteStepFor('2026-12-10', '2026-12-11', []), 1);
  assertEquals(incompleteStepFor('2026-12-10', '2026-12-12', [{ step: 1, sentDate: '2026-12-11' }]), null);
  assertEquals(incompleteStepFor('2026-12-10', '2026-12-13', [{ step: 1, sentDate: '2026-12-11' }]), 2);
  assertEquals(incompleteStepFor('2026-12-10', '2026-12-16', [{ step: 1, sentDate: '2026-12-11' }, { step: 2, sentDate: '2026-12-13' }]), null);
  assertEquals(incompleteStepFor('2026-12-10', '2026-12-17', [{ step: 1, sentDate: '2026-12-11' }, { step: 2, sentDate: '2026-12-13' }]), 3);
});

Deno.test('incompleteStepFor: conta antiga parada recebe o passo 1 e depois um por vez; nunca repete', () => {
  assertEquals(incompleteStepFor('2026-12-01', '2026-12-11', []), 1);
  assertEquals(incompleteStepFor('2026-12-01', '2026-12-13', [{ step: 1, sentDate: '2026-12-11' }]), 2);
  const all = [1, 2, 3].map((step) => ({ step, sentDate: '2026-12-11' }));
  assertEquals(incompleteStepFor('2026-12-01', '2026-12-20', all), null);
});

Deno.test('incompleteStepFor: passa de 30 dias, para de insistir', () => {
  assertEquals(incompleteStepFor('2026-11-11', '2026-12-11', []), 1);
  assertEquals(incompleteStepFor('2026-11-10', '2026-12-11', []), null);
});

Deno.test('incompletePushWanted: só profile, só passos 1 e 2', () => {
  assertEquals(incompletePushWanted('profile', 1), true);
  assertEquals(incompletePushWanted('profile', 2), true);
  assertEquals(incompletePushWanted('profile', 3), false);
  assertEquals(incompletePushWanted('confirm', 1), false);
});

Deno.test('incompletePushDecision: nível da central e horário silencioso', () => {
  assertEquals(incompletePushDecision(undefined, null, 11), 'send');
  assertEquals(incompletePushDecision('basic', null, 11), 'send');
  assertEquals(incompletePushDecision('none', null, 11), 'skip');
  assertEquals(incompletePushDecision('all', { from: 22, to: 7 }, 23), 'quiet');
  assertEquals(incompletePushDecision('all', { from: 22, to: 7 }, 11), 'send');
  assertEquals(incompletePushDecision('none', { from: 22, to: 7 }, 23), 'skip');
});

Deno.test('incompletePushText: pt e en, com e sem nome, sem "grátis"', () => {
  assertEquals(incompletePushText('pt', 1, 'Ana').body, 'Ana, responda a poucas perguntas e o app monta o seu plano.');
  assertEquals(incompletePushText('pt', 2).body, 'Leva cerca de 1 minuto para concluir o seu perfil.');
  assertEquals(incompletePushText('en', 1).body, 'Answer a few quick questions and the app builds your plan.');
  assertEquals(incompletePushText('en', 2, 'Ana').body, 'Ana, it takes about a minute to finish your profile.');
  for (const lang of ['pt', 'en'] as const) {
    for (const step of [1, 2] as const) {
      const { title, body } = incompletePushText(lang, step, 'Ana');
      assertEquals(/gr[aá]tis|gratuit|de gra[cç]a|free/i.test(`${title} ${body}`), false);
    }
  }
});
