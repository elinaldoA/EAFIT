import { describe, it, expect, vi } from 'vitest';
import { applyGoalToRow, applyAgeAdjustment, applyDaysPerWeek, exerciseFitsLimits, applyCardioLast } from './planPersonalization';
import { applyImcAdjustment } from './workoutAdjustments';

const ROWS = ['peito', 'costas', 'ombro', 'biceps', 'triceps', 'quadriceps', 'posterior_coxa', 'gluteos'].flatMap(g => [
  { nome: `Composto ${g}`, grupo_muscular: g, tipo: 'composto', equipamento: 'barra', series: '4', reps: '8-10', descanso: '90s', tecnica: '' },
  { nome: `Isolado ${g}`, grupo_muscular: g, tipo: 'isolado', equipamento: 'halteres', series: '3', reps: '12-15', descanso: '45s', tecnica: '' },
  { nome: g === 'peito' ? 'Supino Reto com Barra' : `Agachamento ${g}`, grupo_muscular: g, tipo: 'composto', equipamento: 'barra', series: '4', reps: '8-10', descanso: '90s', tecnica: '' },
]);

vi.mock('../lib/supabase', () => {
  const query = rows => ({ in: () => query(rows), eq: () => query(rows), single: () => Promise.resolve({ data: null, error: 'offline' }), then: ok => ok({ data: rows, error: null }) });
  return { db: { from: table => ({ select: () => query(table === 'exercise_library' ? ROWS : []) }) } };
});
const { generatePlan } = await import('./workoutTemplates');
const { pickExercisesForFoco } = await import('./exerciseLibrary');

const perfil = { peso: 75, altura: 175, nivel: 'intermediario', local: 'academia' };
const forca = plan => plan.find(d => d.dia === 'Segunda').exercicios;
const treinos = plan => plan.filter(d => !/Descanso|Cardio Leve/.test(d.foco));

describe('objetivo na prescrição', () => {
  it('mantém a faixa do objetivo nos exercícios vindos da biblioteca', async () => {
    const f = forca(await generatePlan({ ...perfil, meta: 'forca' }));
    expect(f.some(e => e.reps === '3-5' && e.series === '5' && e.descanso === '3min')).toBe(true);
    const e = forca(await generatePlan({ ...perfil, meta: 'emagrecer' }));
    expect(e.every(x => x.reps === '15-20' && x.descanso === '30s')).toBe(true);
  });

  it('não pede 3-5 reps a iniciante nem a peso corporal', () => {
    const row = { nome: 'Supino Reto com Barra', tipo: 'composto', equipamento: 'barra', series: '4', reps: '8-10', descanso: '90s' };
    expect(applyGoalToRow(row, 'forca', 'iniciante').reps).toBe('6-8');
    expect(applyGoalToRow({ ...row, equipamento: 'peso corporal' }, 'forca').reps).toBe('8-10');
    expect(applyGoalToRow({ ...row, reps: '30s' }, 'forca').reps).toBe('30s');
  });
});

describe('levantamentos principais na força', () => {
  const row = { tipo: 'composto', equipamento: 'halteres', series: '4', reps: '8-10', descanso: '90s' };

  it('só o levantamento principal recebe 3-5 reps', () => {
    expect(applyGoalToRow({ ...row, nome: 'Supino Reto com Halteres' }, 'forca').reps).toBe('3-5');
    for (const nome of ['Squeeze Press com Halteres', 'Remada Renegada', 'Supino Alternado com Halteres']) {
      expect(applyGoalToRow({ ...row, nome }, 'forca').reps, nome).toBe('6-8');
    }
  });

  it('o sorteio põe os principais na frente', () => {
    const pool = ['A', 'B', 'C', 'D', 'E', 'F'].map(nome => ({ ...row, nome, grupo_muscular: 'peito' }));
    pool.push({ ...row, nome: 'Principal', grupo_muscular: 'peito', principal: true });
    for (let i = 0; i < 20; i++) expect(pickExercisesForFoco(pool)[0].nome).toBe('Principal');
  });
});

describe('idade, limitações e dias', () => {
  it('filtros de joelho, ombro e lombar pegam o que a auditoria achou', () => {
    expect(exerciseFitsLimits('Step-Down', ['joelho'])).toBe(false);
    expect(exerciseFitsLimits('Push Jerk', ['ombro'])).toBe(false);
    expect(exerciseFitsLimits('Rack Pull', ['lombar'])).toBe(false);
    expect(exerciseFitsLimits('Puxada Aberta Frente', ['joelho', 'ombro', 'lombar'])).toBe(true);
  });

  it('60+ não recebe série quase máxima nem salto', () => {
    const [d] = applyAgeAdjustment([{ exercicios: [{ reps: '3-5', descanso: '30s' }] }], 65);
    expect(d.exercicios[0]).toEqual({ reps: '8-10', descanso: '60s' });
    expect(exerciseFitsLimits('Agachamento com Salto', [], 65)).toBe(false);
  });

  it('filtro de joelho reconhece agachamentos com outro nome', () => {
    for (const nome of ['Thruster com Barra', 'Recuo no Smith com Elevação de Perna', 'Extensão de Joelho na Polia', 'Wall Ball']) {
      expect(exerciseFitsLimits(nome, ['joelho']), nome).toBe(false);
    }
  });

  it('limitação de joelho tira agachamento do plano inteiro', async () => {
    const plan = await generatePlan({ ...perfil, meta: 'massa', limitacoes: ['joelho'] });
    const nomes = treinos(plan).flatMap(d => d.exercicios.map(e => e.nome));
    expect(nomes.filter(n => /Agachamento|Afundo|Leg Press|Extensora/.test(n))).toEqual([]);
  });

  it('respeita os dias por semana e preserva as 7 entradas', async () => {
    for (const meta of ['massa', 'forca', 'emagrecer', 'definicao', 'saude', 'resistencia']) {
      for (const dias of ['2', '3', '4', '5']) {
        const plan = await generatePlan({ ...perfil, meta, diasSemana: dias });
        expect(plan).toHaveLength(7);
        expect(treinos(plan)).toHaveLength(Number(dias));
      }
    }
  });

  it('sem escolha de dias o template não muda', () => {
    const days = [{ dia: 'Segunda', foco: 'Superiores' }];
    expect(applyDaysPerWeek(days, '')).toBe(days);
  });

  it('obesidade só corta dias de força de iniciante', () => {
    const day = { dia: 'Segunda', foco: 'Superiores', exercicios: [{ series: '4' }], pos: [] };
    expect(applyImcAdjustment([day], 'obesidade', 'avancado')[0].exercicios[0].series).toBe('4');
    expect(applyImcAdjustment([day, day, day, day], 'obesidade', 'iniciante')[3].foco).toMatch(/Cardio Leve/);
  });

  it('pós-treino: core primeiro e cardio por último, sem trocar a ordem dentro de cada grupo', () => {
    const pos = [{ nome: '🏃 Cardio — Esteira' }, { nome: '🔷 Prancha' }, { nome: '🔷 Abdominal' }];
    const [d] = applyCardioLast([{ dia: 'Segunda', foco: 'Superiores', exercicios: [], pos }]);
    expect(d.pos.map(p => p.nome)).toEqual(['🔷 Prancha', '🔷 Abdominal', '🏃 Cardio — Esteira']);
    const sem = { dia: 'Quarta', foco: 'Descanso Total', exercicios: [] };
    expect(applyCardioLast([sem])[0]).toBe(sem);
  });
});

describe('obesidade, cardio seguro e variedade', async () => {
  const { applySafeCardio } = await import('./planPersonalization');
  const { applyImcAdjustment } = await import('./workoutAdjustments');
  const { pickExercisesForFoco } = await import('./exerciseLibrary');
  const dia = (foco, nome, pos = []) => ({ dia: 'Segunda', foco, exercicios: [{ nome, series: '4', reps: '50-60min', descanso: '-', tecnica: '' }], pos });
  const hiit = dia('Corrida Intervalada', 'Corrida Intervalada (HIIT)');
  const longao = dia('Corrida Longa', 'Corrida Contínua (Longão)');

  it('obesidade com 2 ou 3 treinos não perde dia de musculação', () => {
    for (const n of [2, 3]) {
      const out = applyImcAdjustment(Array.from({ length: n }, () => dia('Superiores', 'Supino')), 'obesidade', 'iniciante');
      expect(out.map(d => d.foco)).toEqual(Array(n).fill('Superiores'));
      expect(out.every(d => d.exercicios[0].series === '3' && d.pos.some(p => p.nome.startsWith('🏃')))).toBe(true);
    }
  });

  it('iniciante, idosos, menores e obesidade não recebem HIIT', () => {
    for (const p of [{ nivel: 'iniciante' }, { idade: 65 }, { idade: 16 }, { bracket: 'obesidade' }]) {
      expect(applySafeCardio([hiit], p)[0].exercicios[0].nome).toBe('Caminhada Rápida ou Bicicleta');
    }
    expect(applySafeCardio([hiit], { nivel: 'avancado', idade: 30, bracket: 'normal' })[0]).toEqual(hiit);
  });

  it('longão: encurta para iniciante e vira caminhada para 60+', () => {
    expect(applySafeCardio([longao], { nivel: 'iniciante' })[0].exercicios[0].reps).toBe('20-30min');
    expect(applySafeCardio([longao], { idade: 65 })[0].exercicios[0].nome).toBe('Caminhada Rápida ou Bicicleta');
  });

  it('cardio do pós-treino: tira HIIT de iniciante e escada só de quem é frágil', () => {
    const cardio = nome => dia('Superiores', 'Supino', [{ nome }]);
    const nome = (n, p) => applySafeCardio([cardio(n)], p)[0].pos[0].nome;
    expect(nome('🏃 Cardio — HIIT Esteira', { nivel: 'iniciante' })).toBe('🏃 Cardio — Caminhada ou Bicicleta');
    expect(nome('🏃 Cardio — Escada', { nivel: 'iniciante' })).toBe('🏃 Cardio — Escada');
    expect(nome('🏃 Cardio — Escada', { bracket: 'obesidade' })).toBe('🏃 Cardio — Caminhada ou Bicicleta');
  });

  const row = nome => ({ nome, grupo_muscular: 'peito', tipo: 'composto' });
  it('não repete o padrão de movimento no dia quando há alternativa', () => {
    const rows = ['Supino Reto com Barra', 'Supino Reto com Halteres', 'Supino Reto no Smith', 'Supino Inclinado com Barra'].map(row);
    for (let i = 0; i < 50; i++) {
      const nomes = pickExercisesForFoco(rows, { count: 2 }).map(e => e.nome);
      expect(nomes).toContain('Supino Inclinado com Barra');
    }
  });

  it('prefere o que ainda não saiu na semana', () => {
    const rows = ['A', 'B', 'C', 'D'].map(row);
    for (let i = 0; i < 50; i++) {
      expect(pickExercisesForFoco(rows, { count: 2, usados: new Set(['A', 'B']) }).map(e => e.nome).sort()).toEqual(['C', 'D']);
    }
  });
});
