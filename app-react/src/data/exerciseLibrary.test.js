import { describe, it, expect, vi, beforeEach } from 'vitest';

const { mockDb } = vi.hoisted(() => ({ mockDb: { from: vi.fn() } }));
vi.mock('../lib/supabase', () => ({ db: mockDb }));

import { pickExercisesForFoco, withLibraryExercises, allowedNiveis, allowedEquipamentos, EQUIPAMENTOS_POR_LOCAL, FOCO_TO_GRUPOS } from './exerciseLibrary';

function row(nome, tipo, grupo_muscular = 'peito') {
  return { nome, tipo, grupo_muscular, series: '3', reps: '10-12', descanso: '60s', tecnica: 'x' };
}

describe('pickExercisesForFoco', () => {
  it('prioriza compostos: até compostoCount vêm do grupo composto quando disponível', () => {
    const candidates = [
      row('C1', 'composto'), row('C2', 'composto'), row('C3', 'composto'),
      row('I1', 'isolado'), row('I2', 'isolado'), row('I3', 'isolado'), row('I4', 'isolado'),
    ];
    const picked = pickExercisesForFoco(candidates, { count: 5, compostoCount: 2 });

    expect(picked).toHaveLength(5);
    const compostosPicked = picked.filter(p => ['C1', 'C2', 'C3'].includes(p.nome));
    expect(compostosPicked.length).toBeGreaterThanOrEqual(2);
  });

  it('nunca repete o mesmo exercício na seleção', () => {
    const candidates = [row('C1', 'composto'), row('I1', 'isolado'), row('I2', 'isolado')];
    const picked = pickExercisesForFoco(candidates, { count: 5, compostoCount: 2 });
    const names = picked.map(p => p.nome);
    expect(new Set(names).size).toBe(names.length);
  });

  it('todo item retornado veio da lista de candidatos', () => {
    const candidates = [row('C1', 'composto'), row('C2', 'composto'), row('I1', 'isolado'), row('I2', 'isolado')];
    const picked = pickExercisesForFoco(candidates, { count: 3, compostoCount: 2 });
    const candidateNames = new Set(candidates.map(c => c.nome));
    picked.forEach(p => expect(candidateNames.has(p.nome)).toBe(true));
  });

  it('se faltar isolado, completa com compostos restantes sem estourar o total', () => {
    const candidates = [row('C1', 'composto'), row('C2', 'composto'), row('C3', 'composto'), row('I1', 'isolado')];
    const picked = pickExercisesForFoco(candidates, { count: 5, compostoCount: 2 });
    expect(picked.length).toBeLessThanOrEqual(4); // só há 4 candidatos no total
    expect(new Set(picked.map(p => p.nome)).size).toBe(picked.length);
  });

  it('sem nenhum composto, preenche o total inteiro com isolados', () => {
    const candidates = [row('I1', 'isolado'), row('I2', 'isolado'), row('I3', 'isolado'), row('I4', 'isolado'), row('I5', 'isolado')];
    const picked = pickExercisesForFoco(candidates, { count: 5, compostoCount: 2 });
    expect(picked).toHaveLength(5);
  });

  it('retorna o formato de exercício esperado pelo resto do app (nome/series/reps/descanso/tecnica)', () => {
    const candidates = [{ nome: 'X', tipo: 'composto', series: '4', reps: '8-10', descanso: '90s', tecnica: 'foo' }];
    const [picked] = pickExercisesForFoco(candidates, { count: 1, compostoCount: 1 });
    expect(picked).toEqual({ nome: 'X', series: '4', reps: '8-10', descanso: '90s', tecnica: 'foo', tipo: 'composto' });
  });

  it('cobre todos os grupos do dia, mesmo com um grupo dominando o pool', () => {
    const candidates = [
      ...Array.from({ length: 12 }, (_, i) => row(`Peito${i}`, i < 6 ? 'composto' : 'isolado', 'peito')),
      row('Ombro1', 'isolado', 'ombro'),
      row('Triceps1', 'isolado', 'triceps'),
    ];
    for (let run = 0; run < 20; run++) {
      const picked = pickExercisesForFoco(candidates, { count: 5, compostoCount: 2, grupos: ['peito', 'ombro', 'triceps'] });
      const nomes = picked.map(p => p.nome);
      expect(nomes).toContain('Ombro1');
      expect(nomes).toContain('Triceps1');
      expect(picked).toHaveLength(5);
    }
  });

  it('distribui os compostos entre grupos diferentes antes de repetir um grupo', () => {
    const candidates = [
      row('P1', 'composto', 'peito'), row('P2', 'composto', 'peito'),
      row('C1', 'composto', 'costas'), row('C2', 'composto', 'costas'),
    ];
    const picked = pickExercisesForFoco(candidates, { count: 2, compostoCount: 2, grupos: ['peito', 'costas'] });
    expect(picked.filter(p => p.nome.startsWith('P'))).toHaveLength(1);
    expect(picked.filter(p => p.nome.startsWith('C'))).toHaveLength(1);
  });

  it('garantir: traz o composto que casa com cada expressão, mesmo entre muitos candidatos', () => {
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
      }).map(p => p.nome);
      expect(picked).toContain('Puxada Aberta');
      expect(picked).toContain('Desenvolvimento Barra');
      expect(picked).toHaveLength(7);
      expect(new Set(picked).size).toBe(7);
    }
  });

  it('garantirIsolado: traz a elevação lateral mesmo entre muitos isolados', () => {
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
      }).map(p => p.nome);
      expect(picked).toContain('Elevação Lateral com Halteres');
      expect(picked).toContain('Desenvolvimento Barra');
      expect(picked).toHaveLength(7);
    }
  });

  it('garantir: sem candidato que case, segue o sorteio normal', () => {
    const candidates = [row('C1', 'composto'), row('C2', 'composto'), row('I1', 'isolado'), row('I2', 'isolado')];
    const picked = pickExercisesForFoco(candidates, { count: 3, compostoCount: 2, garantir: [/^puxada/i] });
    expect(picked).toHaveLength(3);
  });
});

describe('allowedNiveis', () => {
  it('iniciante só recebe exercícios de nível iniciante', () => {
    expect(allowedNiveis('iniciante')).toEqual(['iniciante']);
  });

  it('avançado recebe todos os níveis', () => {
    expect(allowedNiveis('avancado')).toEqual(['iniciante', 'intermediario', 'avancado']);
  });

  it('nível ausente ou desconhecido conta como intermediário', () => {
    expect(allowedNiveis(undefined)).toEqual(['iniciante', 'intermediario']);
    expect(allowedNiveis('xyz')).toEqual(['iniciante', 'intermediario']);
  });
});

describe('allowedEquipamentos', () => {
  it('academia não recebe peso corporal nem elástico', () => {
    expect(allowedEquipamentos('academia')).not.toContain('peso corporal');
    expect(allowedEquipamentos('academia')).not.toContain('elástico');
    expect(allowedEquipamentos('academia')).toEqual(expect.arrayContaining(['barra', 'máquina', 'polia']));
  });

  it('casa não recebe máquina, polia nem barra', () => {
    expect(allowedEquipamentos('casa')).toEqual(expect.not.arrayContaining(['máquina', 'polia', 'barra']));
    expect(allowedEquipamentos('casa')).toContain('peso corporal');
  });

  it('condomínio tem halteres e polia, sem barra, anilha nem máquina guiada', () => {
    expect(allowedEquipamentos('condominio')).toEqual(expect.arrayContaining(['halteres', 'polia', 'peso corporal', 'elástico']));
    expect(allowedEquipamentos('condominio')).toEqual(expect.not.arrayContaining(['máquina', 'barra', 'anilha']));
  });

  it('local ausente ou desconhecido conta como academia', () => {
    expect(allowedEquipamentos(undefined)).toEqual(EQUIPAMENTOS_POR_LOCAL.academia);
    expect(allowedEquipamentos('praia')).toEqual(EQUIPAMENTOS_POR_LOCAL.academia);
  });
});

function chainResolving(result, calls = []) {
  const chain = {
    select: () => chain,
    eq: () => chain,
    in: (col, values) => { calls.push([col, values]); return chain; },
    then: (resolve, reject) => Promise.resolve(result).then(resolve, reject),
  };
  return chain;
}

describe('withLibraryExercises', () => {
  beforeEach(() => { mockDb.from.mockReset(); });

  const poolDeCandidatos = [
    row('C1', 'composto'), row('C2', 'composto'), row('I1', 'isolado'), row('I2', 'isolado'), row('I3', 'isolado'),
  ];

  it('substitui exercicios de um dia com foco mapeado quando há candidatos suficientes', async () => {
    mockDb.from.mockImplementation(() => chainResolving({ data: poolDeCandidatos, error: null }));

    const days = [{ dia: 'Segunda', foco: 'Peito / Ombro / Tríceps', exercicios: [{ nome: 'Antigo', series: '3', reps: '10', descanso: '60s', tecnica: '' }], pos: [{ nome: 'Pos', series: '-', reps: '-', descanso: '-', tecnica: '' }] }];
    const [result] = await withLibraryExercises(days);

    expect(result.dia).toBe('Segunda');
    expect(result.foco).toBe('Peito / Ombro / Tríceps');
    expect(result.pos).toEqual(days[0].pos); // pos não muda
    expect(result.exercicios).not.toEqual(days[0].exercicios); // exercicios foi substituído
    expect(result.exercicios.length).toBeGreaterThan(0);
  });

  it('mantém o dia igual quando o foco não tem mapeamento (ex.: Descanso Total)', async () => {
    mockDb.from.mockImplementation(() => chainResolving({ data: poolDeCandidatos, error: null }));

    const days = [{ dia: 'Domingo', foco: 'Descanso Total', exercicios: [{ nome: 'Sem treino', series: '-', reps: '-', descanso: '-', tecnica: '' }], pos: [] }];
    const [result] = await withLibraryExercises(days);

    expect(result).toEqual(days[0]);
    expect(mockDb.from).not.toHaveBeenCalled();
  });

  it('mantém o dia igual quando o pool de candidatos é pequeno demais', async () => {
    mockDb.from.mockImplementation(() => chainResolving({ data: [row('C1', 'composto')], error: null }));

    const days = [{ dia: 'Segunda', foco: 'Ombro / Força', exercicios: [{ nome: 'Antigo', series: '3', reps: '10', descanso: '60s', tecnica: '' }], pos: [] }];
    const [result] = await withLibraryExercises(days);

    expect(result).toEqual(days[0]);
  });

  it('mantém o dia igual e não lança erro quando a busca na biblioteca falha', async () => {
    mockDb.from.mockImplementation(() => chainResolving({ data: null, error: new Error('rede indisponível') }));

    const days = [{ dia: 'Segunda', foco: 'Pernas / Quadríceps', exercicios: [{ nome: 'Antigo', series: '3', reps: '10', descanso: '60s', tecnica: '' }], pos: [] }];
    const [result] = await withLibraryExercises(days);

    expect(result).toEqual(days[0]);
  });

  it('busca a biblioteca uma vez só pra semana inteira, filtrando pelo nível', async () => {
    const calls = [];
    mockDb.from.mockImplementation(() => chainResolving({ data: poolDeCandidatos, error: null }, calls));

    const days = [
      { dia: 'Segunda', foco: 'Peito / Tríceps', exercicios: [], pos: [] },
      { dia: 'Terça', foco: 'Costas / Bíceps', exercicios: [], pos: [] },
      { dia: 'Quarta', foco: 'Pernas / Quadríceps', exercicios: [], pos: [] },
    ];
    await withLibraryExercises(days, 'iniciante');

    expect(mockDb.from).toHaveBeenCalledTimes(1);
    expect(calls).toContainEqual(['nivel_minimo', ['iniciante']]);
    expect(calls).toContainEqual(['equipamento', EQUIPAMENTOS_POR_LOCAL.academia]);
    const [, grupos] = calls.find(([col]) => col === 'grupo_muscular');
    expect(grupos.sort()).toEqual(['biceps', 'costas', 'peito', 'quadriceps', 'triceps']);
  });

  it('só usa candidatos dos grupos do próprio dia', async () => {
    const pool = [
      row('P1', 'composto', 'peito'), row('P2', 'isolado', 'peito'), row('T1', 'isolado', 'triceps'),
      row('Q1', 'composto', 'quadriceps'), row('Q2', 'isolado', 'quadriceps'),
    ];
    mockDb.from.mockImplementation(() => chainResolving({ data: pool, error: null }));

    const days = [{ dia: 'Segunda', foco: 'Peito / Tríceps', exercicios: [{ nome: 'Antigo', series: '3', reps: '10', descanso: '60s', tecnica: '' }], pos: [] }];
    const [result] = await withLibraryExercises(days, 'intermediario');

    expect(result.exercicios.map(e => e.nome).sort()).toEqual(['P1', 'P2', 'T1']);
  });

  it('cobre todos os focos de treino de força usados nos 6 templates', () => {
    const esperados = [
      'Peito / Ombro / Tríceps', 'Peito / Tríceps', 'Costas / Bíceps', 'Pernas / Quadríceps',
      'Superiores / Força', 'Ombro / Força', 'Posterior / Glúteos', 'Superiores', 'Força / Estabilidade',
    ];
    esperados.forEach(foco => expect(FOCO_TO_GRUPOS[foco]).toBeDefined());
  });
});

describe('withLibraryExercises — equipamento do local', () => {
  beforeEach(() => { mockDb.from.mockReset(); });
  const ex = nome => ({ nome, series: '3', reps: '10', descanso: '60s', tecnica: '' });

  it('condomínio: tira barra/máquina/esteira do dia que ficou com o template e repõe da biblioteca', async () => {
    mockDb.from.mockImplementation(() => chainResolving({ data: [row('Afundo', 'composto', 'quadriceps')], error: null }));
    const days = [{ dia: 'Quarta', foco: 'Pernas / Quadríceps',
      exercicios: [ex('Agachamento Livre'), ex('Leg Press 45°'), ex('Afundo Búlgaro')],
      pos: [ex('🏃 Cardio — Esteira'), ex('🔷 Prancha Frontal Estática')] }];
    const [r] = await withLibraryExercises(days, 'intermediario', 'condominio');
    expect(r.exercicios.map(e => e.nome).sort()).toEqual(['Afundo', 'Afundo Búlgaro']);
    expect(r.pos.map(e => e.nome)).toEqual(['🔷 Prancha Frontal Estática']);
  });

  it('condomínio: biblioteca fora do ar ainda remove o que o local não tem', async () => {
    mockDb.from.mockImplementation(() => chainResolving({ data: null, error: new Error('rede') }));
    const days = [{ dia: 'Terça', foco: 'Costas / Bíceps', exercicios: [ex('Remada Curvada com Barra'), ex('Puxada Aberta Frente')], pos: [] }];
    const [r] = await withLibraryExercises(days, 'intermediario', 'condominio');
    expect(r.exercicios.map(e => e.nome)).toEqual(['Puxada Aberta Frente']); // polia existe no condomínio
  });

  it('casa: sem polia nem puxada', async () => {
    mockDb.from.mockImplementation(() => chainResolving({ data: null, error: new Error('rede') }));
    const days = [{ dia: 'Terça', foco: 'Costas / Bíceps', exercicios: [ex('Puxada Aberta Frente'), ex('Remada Unilateral com Halter')], pos: [] }];
    const [r] = await withLibraryExercises(days, 'intermediario', 'casa');
    expect(r.exercicios.map(e => e.nome)).toEqual(['Remada Unilateral com Halter']);
  });

  it('academia não é alterada', async () => {
    mockDb.from.mockImplementation(() => chainResolving({ data: null, error: new Error('rede') }));
    const days = [{ dia: 'Quarta', foco: 'Pernas / Quadríceps', exercicios: [ex('Leg Press 45°')], pos: [ex('🏃 Cardio — Esteira')] }];
    const [r] = await withLibraryExercises(days, 'intermediario', 'academia');
    expect(r).toEqual(days[0]);
  });

  it('se nada do template cabe e não há biblioteca, mantém o dia (não deixa vazio)', async () => {
    mockDb.from.mockImplementation(() => chainResolving({ data: null, error: new Error('rede') }));
    const days = [{ dia: 'Quarta', foco: 'Pernas / Quadríceps', exercicios: [ex('Leg Press 45°')], pos: [] }];
    const [r] = await withLibraryExercises(days, 'intermediario', 'casa');
    expect(r.exercicios.length).toBe(1);
  });
});
