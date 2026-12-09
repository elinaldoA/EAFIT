// Espelha app-react/src/data/exerciseLibrary.test.js — mesmos casos principais,
// pra confirmar que o PORT pro Deno se comporta igual ao original em JS.
import { assert, assertEquals } from 'jsr:@std/assert@1';
import { allowedNiveis, EQUIPAMENTOS_POR_LOCAL, pickExercisesForFoco, withLibraryExercises, type LibraryClient, type LibraryRow } from './exerciseLibrary.ts';
import type { Day } from './workoutAdjustments.ts';

function row(nome: string, tipo: string, grupo_muscular = 'peito'): LibraryRow {
  return { nome, tipo, grupo_muscular, series: '3', reps: '10-12', descanso: '60s', tecnica: 'x' };
}

function fakeClient(rows: LibraryRow[], calls: Array<[string, unknown]> = []): LibraryClient {
  const query = {
    in(col: string, values: string[]) { calls.push([col, values]); return query; },
    eq() { return query; },
    then(resolve: (v: { data: LibraryRow[]; error: null }) => unknown) {
      return Promise.resolve({ data: rows, error: null }).then(resolve);
    },
  };
  return { from: () => ({ select: () => query }) } as unknown as LibraryClient;
}

Deno.test('allowedNiveis - iniciante só iniciante, avançado todos, desconhecido = intermediário', () => {
  assertEquals(allowedNiveis('iniciante'), ['iniciante']);
  assertEquals(allowedNiveis('avancado'), ['iniciante', 'intermediario', 'avancado']);
  assertEquals(allowedNiveis(undefined), ['iniciante', 'intermediario']);
});

Deno.test('pickExercisesForFoco - cobre todos os grupos do dia sem repetir exercício', () => {
  const candidates = [
    ...Array.from({ length: 12 }, (_, i) => row(`Peito${i}`, i < 6 ? 'composto' : 'isolado', 'peito')),
    row('Ombro1', 'isolado', 'ombro'),
    row('Triceps1', 'isolado', 'triceps'),
  ];
  for (let run = 0; run < 20; run++) {
    const nomes = pickExercisesForFoco(candidates, { count: 5, compostoCount: 2, grupos: ['peito', 'ombro', 'triceps'] }).map(p => p.nome);
    assertEquals(nomes.length, 5);
    assertEquals(new Set(nomes).size, 5);
    assert(nomes.includes('Ombro1'));
    assert(nomes.includes('Triceps1'));
  }
});

Deno.test('pickExercisesForFoco - garantir traz puxada e desenvolvimento entre muitos candidatos', () => {
  const candidates = [
    ...Array.from({ length: 8 }, (_, i) => row(`Supino${i}`, 'composto', 'peito')),
    ...Array.from({ length: 8 }, (_, i) => row(`Remada${i}`, 'composto', 'costas')),
    row('Puxada Aberta', 'composto', 'costas'),
    ...Array.from({ length: 8 }, (_, i) => row(`Rosca${i}`, 'isolado', 'biceps')),
    ...Array.from({ length: 6 }, (_, i) => row(`Lateral${i}`, 'isolado', 'ombro')),
    row('Desenvolvimento Barra', 'composto', 'ombro'),
  ];
  for (let run = 0; run < 30; run++) {
    const picked = pickExercisesForFoco(candidates, {
      count: 7, compostoCount: 3, grupos: ['peito', 'costas', 'ombro', 'biceps'],
      garantir: [/^puxada/i, /^desenvolvimento/i],
    }).map((p) => p.nome);
    assert(picked.includes('Puxada Aberta'));
    assert(picked.includes('Desenvolvimento Barra'));
    assertEquals(picked.length, 7);
    assertEquals(new Set(picked).size, 7);
  }
});

Deno.test('pickExercisesForFoco - garantirIsolado traz a elevação lateral entre muitos isolados', () => {
  const candidates = [
    ...Array.from({ length: 8 }, (_, i) => row(`Supino${i}`, 'composto', 'peito')),
    ...Array.from({ length: 8 }, (_, i) => row(`Remada${i}`, 'composto', 'costas')),
    ...Array.from({ length: 8 }, (_, i) => row(`Rosca${i}`, 'isolado', 'biceps')),
    ...Array.from({ length: 8 }, (_, i) => row(`Crucifixo${i}`, 'isolado', 'peito')),
    row('Elevação Lateral com Halteres', 'isolado', 'ombro'),
    row('Desenvolvimento Barra', 'composto', 'ombro'),
  ];
  for (let run = 0; run < 30; run++) {
    const picked = pickExercisesForFoco(candidates, {
      count: 7, compostoCount: 3, grupos: ['peito', 'costas', 'ombro', 'biceps'],
      garantir: [/^desenvolvimento/i], garantirIsolado: [/^eleva[cç][aã]o lateral/i],
    }).map((p) => p.nome);
    assert(picked.includes('Elevação Lateral com Halteres'));
    assert(picked.includes('Desenvolvimento Barra'));
    assertEquals(picked.length, 7);
  }
});

Deno.test('pickExercisesForFoco - garantir sem candidato segue o sorteio normal', () => {
  const candidates = [row('C1', 'composto'), row('C2', 'composto'), row('I1', 'isolado'), row('I2', 'isolado')];
  assertEquals(pickExercisesForFoco(candidates, { count: 3, compostoCount: 2, garantir: [/^puxada/i] }).length, 3);
});

Deno.test('withLibraryExercises - uma consulta só, filtrada pelo nível, mantendo pos e dias sem mapeamento', async () => {
  const calls: Array<[string, unknown]> = [];
  const client = fakeClient([row('P1', 'composto'), row('P2', 'isolado'), row('T1', 'isolado', 'triceps')], calls);
  const days: Day[] = [
    { dia: 'Segunda', foco: 'Peito / Tríceps', exercicios: [], pos: [{ nome: 'Pos', series: '-', reps: '-', descanso: '-', tecnica: '' }] },
    { dia: 'Domingo', foco: 'Descanso Total', exercicios: [{ nome: 'Sem treino', series: '-', reps: '-', descanso: '-', tecnica: '' }], pos: [] },
  ];

  const [seg, dom] = await withLibraryExercises(client, days, 'iniciante');

  assertEquals(seg.exercicios.map(e => e.nome).sort(), ['P1', 'P2', 'T1']);
  assertEquals(seg.pos, days[0].pos);
  assertEquals(dom, days[1]);
  assertEquals(calls.find(([col]) => col === 'nivel_minimo')?.[1], ['iniciante']);
  assertEquals(calls.find(([col]) => col === 'equipamento')?.[1], EQUIPAMENTOS_POR_LOCAL.academia);
});

Deno.test('withLibraryExercises - treino em casa filtra pelos equipamentos de casa', async () => {
  const calls: Array<[string, unknown]> = [];
  const client = fakeClient([row('P1', 'composto'), row('P2', 'isolado'), row('T1', 'isolado', 'triceps')], calls);
  await withLibraryExercises(client, [{ dia: 'Segunda', foco: 'Peito / Tríceps', exercicios: [], pos: [] }], 'iniciante', 'casa');
  const equip = calls.find(([col]) => col === 'equipamento')?.[1] as string[];
  assert(equip.includes('peso corporal'));
  assert(!equip.includes('máquina'));
});
