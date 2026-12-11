import { assertEquals } from 'jsr:@std/assert@1';
import { incompleteKind, incompleteStepFor } from './incompleteSignup.ts';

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
