// Regressões da revisão dos treinos pelo educador físico (C1 a C5 e I1).
import { describe, it, expect, vi } from 'vitest';
import * as app from './planPersonalization';
import { applySafePos, exerciseFitsLimits, exerciseNeedsBar } from './planPersonalization';
import { applyImcAdjustment, exerciseFitsLocal, needsLowImpact } from './workoutAdjustments';
import { travelDay } from '../lib/travelWorkout';
import { buildRunRoutine } from '../lib/mobility';
import { EXERCISE_GIFS } from './exerciseGifs';
import { EXERCISE_YOUTUBE } from './exerciseYoutube';
import { EXERCISE_VIDEOS } from './exerciseVideos';
import { names, techniques } from '../i18n/en/exercises';
import * as servidor from '../../../supabase/functions/_shared/planPersonalization.ts';
import * as servidorImc from '../../../supabase/functions/_shared/workoutAdjustments.ts';

const linha = (nome, grupo_muscular, tipo, equipamento = 'halteres', nivel_minimo = 'iniciante') =>
  ({ nome, grupo_muscular, tipo, equipamento, nivel_minimo, series: tipo === 'composto' ? '4' : '3', reps: '8-10', descanso: '90s', tecnica: '' });

const BIBLIOTECA = [
  linha('Supino Reto com Halteres', 'peito', 'composto'), linha('Flexão de Braço', 'peito', 'composto', 'peso corporal'),
  linha('Supino Inclinado com Halteres', 'peito', 'composto'), linha('Crucifixo Reto com Halteres', 'peito', 'isolado'),
  linha('Puxada com Elástico', 'costas', 'composto', 'elástico'), linha('Barra Fixa (peso corporal)', 'costas', 'composto', 'peso corporal'),
  linha('Barra Fixa Negativa', 'costas', 'composto', 'peso corporal'), linha('Remada Invertida (Peso Corporal)', 'costas', 'composto', 'peso corporal'),
  linha('Remada Unilateral com Halter', 'costas', 'composto'), linha('Remada com Elástico', 'costas', 'composto', 'elástico'),
  linha('Encolhimento com Halteres', 'costas', 'isolado'),
  linha('Puxada Aberta Frente', 'costas', 'composto', 'polia'), linha('Remada Baixa na Polia', 'costas', 'composto', 'polia'),
  linha('Desenvolvimento com Halteres', 'ombro', 'composto'), linha('Elevação Lateral com Halteres', 'ombro', 'isolado'),
  linha('Elevação Frontal com Halteres', 'ombro', 'isolado'),
  linha('Rosca Alternada', 'biceps', 'isolado'), linha('Rosca Martelo', 'biceps', 'isolado'),
  linha('Tríceps Francês com Halter', 'triceps', 'isolado'), linha('Tríceps Coice', 'triceps', 'isolado'),
];

vi.mock('../lib/supabase', () => {
  const query = rows => ({ in: () => query(rows), eq: () => query(rows), single: () => Promise.resolve({ data: null, error: 'offline' }), then: ok => ok({ data: rows(), error: null }) });
  return { db: { from: table => ({ select: () => query(() => (table === 'exercise_library' ? BIBLIOTECA : [])) }) } };
});
const { generatePlan } = await import('./workoutTemplates');

const perfil = { peso: 75, altura: 175, nivel: 'intermediario', local: 'academia', meta: 'massa' };
const posDe = plan => plan.flatMap(d => d.pos.map(p => p.nome));
const exerciciosDe = plan => plan.flatMap(d => d.exercicios.map(e => e.nome));

describe('C1: cardio vetado pelo joelho vira bicicleta', () => {
  it('troca HIIT, esteira e escada, sem só remover', async () => {
    for (const nivel of ['intermediario', 'avancado']) {
      const plan = await generatePlan({ ...perfil, nivel, limitacoes: ['joelho'] });
      expect(posDe(plan).filter(n => /HIIT|Escada/.test(n))).toEqual([]);
      const sexta = plan.find(d => d.dia === 'Sexta').pos;
      expect(sexta.at(-1)).toMatchObject({ nome: '🏃 Cardio — Bicicleta', reps: '15min · Moderado' });
    }
    expect(names['Cardio — Bicicleta']).toBeTruthy();
  });

  it('caminhada inclinada continua valendo', () => {
    expect(exerciseFitsLimits('🏃 Cardio — Esteira Inclinada', ['joelho'])).toBe(true);
    expect(exerciseFitsLimits('🏃 Cardio — Esteira', ['joelho'])).toBe(false);
  });
});

describe('C2: core pesado só para quem aguenta', () => {
  const pesado = /Ab Wheel|Pendurado|Prancha com Peso/;

  it('iniciante, 60+, menor de 18 e lombar recebem variantes leves', async () => {
    for (const extra of [{ nivel: 'iniciante' }, { idade: 65 }, { idade: 16 }, { limitacoes: ['lombar'] }]) {
      const plan = await generatePlan({ ...perfil, ...extra });
      expect(posDe(plan).filter(n => pesado.test(n)), JSON.stringify(extra)).toEqual([]);
      const segunda = plan.find(d => d.dia === 'Segunda').pos.map(p => p.nome);
      expect(segunda).toEqual(expect.arrayContaining(['🔷 Dead Bug (Core Anti-Extensão)', '🔷 Prancha Frontal Estática']));
      expect(new Set(segunda).size).toBe(segunda.length);
    }
  });

  it('lombar não recebe roda nem elevação de pernas', async () => {
    const plan = await generatePlan({ ...perfil, limitacoes: ['lombar'] });
    expect(posDe(plan).filter(n => /Roda|Elevação de Pernas|Tesoura/.test(n))).toEqual([]);
  });

  it('avançado sem restrição mantém o bloco original', async () => {
    const plan = await generatePlan({ ...perfil, nivel: 'avancado', idade: 30 });
    expect(posDe(plan).filter(n => pesado.test(n)).length).toBeGreaterThanOrEqual(3);
  });
});

describe('C3: barra em casa e negativa', () => {
  const casa = { ...perfil, local: 'casa', nivel: 'avancado', diasSemana: '4' };

  it('sem barra (padrão) nada depende de barra, e ainda há puxada e remada', async () => {
    for (let i = 0; i < 30; i++) {
      const plan = await generatePlan(casa);
      expect([...exerciciosDe(plan), ...posDe(plan)].filter(exerciseNeedsBar)).toEqual([]);
      for (const d of plan.filter(x => x.foco === 'Superiores')) {
        const n = d.exercicios.map(e => e.nome);
        expect(n.some(x => /^Puxada/.test(x)) && n.some(x => /^Remada/.test(x))).toBe(true);
      }
    }
  });

  it('com barra ela pode ser sorteada; a academia não muda', async () => {
    let comBarra = false;
    for (let i = 0; i < 40; i++) comBarra ||= exerciciosDe(await generatePlan({ ...casa, temBarra: true })).some(exerciseNeedsBar);
    expect(comBarra).toBe(true);
    expect(exerciseFitsLocal('Barra Fixa (peso corporal)', 'casa')).toBe(false);
    expect(exerciseFitsLocal('Barra Fixa (peso corporal)', 'casa', true)).toBe(true);
    expect(exerciseFitsLocal('Barra Fixa (peso corporal)', 'academia')).toBe(true);
  });

  it('negativa fica fora para iniciante, 60+ e obesidade', () => {
    const n = 'Barra Fixa Negativa';
    expect(exerciseFitsLimits(n, [], 30, { nivel: 'intermediario' })).toBe(true);
    expect(exerciseFitsLimits(n, [], 30, { nivel: 'iniciante' })).toBe(false);
    expect(exerciseFitsLimits(n, [], 62)).toBe(false);
    expect(exerciseFitsLimits(n, [], 30, { bracket: 'obesidade' })).toBe(false);
  });
});

describe('C4: puxar pelo menos tanto quanto empurrar', () => {
  const grupo = new Map(BIBLIOTECA.map(r => [r.nome, r.grupo_muscular]));
  // Troca por nível (LEVEL_EXERCISE_SUBS) feita no iniciante.
  grupo.set('Puxada Aberta Assistida', 'costas');
  const semana = plan => {
    const s = { puxar: 0, empurrar: 0 };
    for (const e of plan.flatMap(d => d.exercicios)) {
      const g = grupo.get(e.nome);
      if (g === 'costas' || g === 'biceps') s.puxar += Number(e.series);
      if (g === 'peito' || g === 'triceps' || /^Desenvolvimento/.test(e.nome)) s.empurrar += Number(e.series);
    }
    return s;
  };

  it('dia Superiores: 2 de costas, 1 de peito e 1 de ombro entre os compostos', async () => {
    for (let i = 0; i < 30; i++) {
      const plan = await generatePlan({ ...perfil, diasSemana: '4' });
      for (const d of plan.filter(x => x.foco === 'Superiores')) {
        const n = d.exercicios.map(e => e.nome);
        expect(n.filter(x => grupo.get(x) === 'costas')).toHaveLength(2);
        expect(n.filter(x => grupo.get(x) === 'peito')).toHaveLength(1);
        expect(n.some(x => /^Puxada|^Barra Fixa/.test(x))).toBe(true);
        expect(n.some(x => /^Remada/.test(x))).toBe(true);
        expect(n.some(x => /^Desenvolvimento/.test(x))).toBe(true);
      }
    }
  });

  it('volume semanal', async () => {
    for (const meta of ['massa', 'forca', 'definicao', 'saude', 'emagrecer']) {
      for (const diasSemana of ['', '2', '3', '4', '5']) {
        for (const nivel of ['iniciante', 'intermediario', 'avancado']) {
          for (let i = 0; i < 5; i++) {
            const plan = await generatePlan({ ...perfil, meta, diasSemana, nivel });
            const s = semana(plan);
            expect(s.puxar, `${meta} ${diasSemana} ${nivel}`).toBeGreaterThanOrEqual(s.empurrar);
            for (const d of plan) {
              expect(d.exercicios.reduce((t, e) => t + (Number(e.series) || 0), 0)).toBeLessThanOrEqual(24);
              expect(d.exercicios.filter(e => 'teto' in e || 'tipo' in e)).toEqual([]);
            }
          }
        }
      }
    }
  });
});

describe('ajustes do QA e do educador físico', () => {
  it('linha de costas reforçada para em 5 séries no avançado', () => {
    const row = { nome: 'Remada com Elástico', grupo_muscular: 'costas', tipo: 'composto', equipamento: 'elástico', series: '4', reps: '8-10', descanso: '90s', tecnica: '' };
    for (const mod of [app, servidor]) {
      const linhaForca = mod.applyGoalToRow(row, 'forca', 'avancado');
      const [d] = mod.applyVolumeLimits([{ exercicios: [{ ...linhaForca, series: '6' }] }]);
      expect(d.exercicios[0].series).toBe('5');
      expect(d.exercicios[0]).not.toHaveProperty('teto');
    }
  });

  it('teto do dia: corta isolado até 3, composto até 4, isolado até 2 e composto até 3', () => {
    const ex = (nome, series, tipo) => ({ nome, series: String(series), ...(tipo && { tipo }) });
    const cortar = (mod, lista) => mod.applyVolumeLimits([{ exercicios: lista }])[0].exercicios.map(e => Number(e.series));
    for (const mod of [app, servidor]) {
      for (const tipos of [['composto', 'isolado'], [undefined, undefined]]) { // biblioteca e template
        const [c, i] = tipos;
        // 27 séries: só os isolados cedem, e a rosca não é poupada.
        expect(cortar(mod, [
          ex('Supino Reto com Barra', 5, c), ex('Desenvolvimento com Barra', 5, c), ex('Puxada Aberta Frente', 5, c),
          ex('Remada Curvada com Barra', 4, c), ex('Rosca Scott', 4, i), ex('Tríceps Testa com Barra W', 4, i),
        ])).toEqual([5, 4, 5, 4, 3, 3]);
      }
      // Sobra depois das duas primeiras etapas: isolado vai a 2 antes de composto a 3.
      expect(cortar(mod, [
        ...['A', 'B', 'C', 'D', 'E'].map(n => ex(`Supino ${n}`, 4, 'composto')), ex('Rosca Scott', 4, 'isolado'), ex('Face Pull', 4, 'isolado'),
      ])).toEqual([4, 4, 4, 4, 4, 2, 2]);
      // O tipo da biblioteca vale mais que o nome.
      expect(cortar(mod, [ex('Squeeze Press', 6, 'composto'), ...['A', 'B', 'C', 'D'].map(n => ex(`Supino ${n}`, 4, 'composto')), ex('Rosca Scott', 4, 'isolado')])[5]).toBe(3);
    }
  });

  it('hollow, russian e elevação deitado saem para quem pede core leve', () => {
    const pos = ['🔷 Hollow Hold (Canoa)', '🔷 Russian Twist com Halter', '🔷 Elevação de Pernas Deitado'].map(nome => ({ nome }));
    for (const prefs of [{ idade: 65 }, { nivel: 'iniciante' }, { bracket: 'obesidade' }, { limitacoes: ['lombar'] }]) {
      const [d] = applySafePos([{ pos }], prefs);
      expect(d.pos.map(p => p.nome).filter(n => /Hollow|Russian|Pernas/.test(n)), JSON.stringify(prefs)).toEqual([]);
      expect(d.pos).toHaveLength(3);
    }
    expect(exerciseFitsLimits('Hollow Rock', ['lombar'])).toBe(false);
  });

  it('obesidade iniciante não perde sessão de cardio', () => {
    const dias = ['Peito', 'Costas', 'Pernas', 'Ombro', 'Posterior'].map(foco => ({ dia: foco, foco, exercicios: [], pos: [] }));
    const out = applyImcAdjustment(dias, 'obesidade', 'iniciante');
    expect(out.filter(d => /Cardio Leve/.test(d.foco) || d.pos.some(p => p.nome.startsWith('🏃')))).toHaveLength(5);
  });

  it('pendurados pelo nome também pedem barra', () => {
    for (const n of ['Mergulho Coreano', 'Sustentação na Barra com Toalha', 'Sustentação com Uma Mão na Barra']) expect(exerciseNeedsBar(n), n).toBe(true);
  });

  it('circuito de viagem: ombro e lombar sem minhoca, joelho com balanço de pernas', () => {
    const nomes = l => travelDay({ dia: 'Segunda' }, { limitacoes: [l] }).exercicios.map(e => e.nome);
    for (const l of ['ombro', 'lombar']) expect(nomes(l)).toContain('Bird Dog');
    expect(nomes('joelho')).toContain('Balanço de Pernas Frontal');
    expect(nomes('joelho')).not.toContain('Caminhada Abraçando o Joelho');
  });
});

describe('C5: obesidade iniciante não perde padrão de movimento', () => {
  const dia = (d, foco) => ({ dia: d, foco, exercicios: [{ nome: foco, series: '4' }], pos: [] });
  const semana = [
    dia('Segunda', 'Peito / Ombro / Tríceps'), dia('Terça', 'Costas / Bíceps'), dia('Quarta', 'Pernas / Quadríceps'),
    dia('Quinta', 'Superiores / Força'), dia('Sexta', 'Posterior / Glúteos'),
  ];

  it.each([['app', applyImcAdjustment], ['servidor', servidorImc.applyImcAdjustment]])('%s', (_, ajustar) => {
    const out = ajustar(semana, 'obesidade', 'iniciante');
    expect(out.map(d => d.foco)).toEqual([
      'Peito / Ombro / Tríceps', 'Costas / Bíceps', 'Pernas / Quadríceps', 'Cardio Leve / Recuperação', 'Posterior / Glúteos',
    ]);
    expect(out[4].exercicios[0].series).toBe('3');
  });
});

describe('I1: viagem e corrida respeitam o perfil', () => {
  const impacto = /Corrida|Polichinelo/;
  const viagem = md => travelDay({ dia: 'Segunda' }, md).exercicios;

  it.each([
    [{ nivel: 'iniciante' }], [{ idade: 65 }], [{ idade: 15 }], [{ peso: 110, altura: 170 }], [{ limitacoes: ['joelho'] }],
  ])('sem impacto para %o', md => {
    expect(needsLowImpact(md)).toBe(true);
    const nomes = [...viagem(md), ...buildRunRoutine('pre', 5, 1, md)].map(e => e.nome);
    expect(nomes.filter(n => impacto.test(n))).toEqual([]);
    expect(nomes.filter(n => !exerciseFitsLimits(n, md.limitacoes, md.idade))).toEqual([]);
    expect(viagem(md).length).toBeGreaterThanOrEqual(5);
    expect(buildRunRoutine('pre', 5, 1, md).length).toBeGreaterThan(0);
  });

  it('joelho e lombar: nenhum vetado, com demonstração e tradução', () => {
    for (const md of [{ limitacoes: ['joelho'] }, { limitacoes: ['ombro'] }, { limitacoes: ['lombar'] }, { nivel: 'iniciante' }]) {
      for (const e of viagem(md)) {
        expect(exerciseFitsLimits(e.nome, md.limitacoes), e.nome).toBe(true);
        expect(EXERCISE_GIFS[e.nome] || EXERCISE_YOUTUBE[e.nome] || EXERCISE_VIDEOS[e.nome], e.nome).toBeTruthy();
        expect(names[e.nome] && techniques[e.tecnica], e.nome).toBeTruthy();
      }
    }
  });

  it('quem não tem restrição continua com o circuito e o aquecimento de sempre', () => {
    const md = { nivel: 'avancado', idade: 30, peso: 75, altura: 175 };
    expect(viagem(md)[0].nome).toBe('Corrida com Joelhos Altos');
    expect(buildRunRoutine('pre', 5, 1, md)[0].nome).toBe('Polichinelo');
  });
});

describe('cópia do servidor', () => {
  it('troca o pós-treino do mesmo jeito que o app', () => {
    const days = [{ dia: 'Sexta', foco: 'Posterior / Glúteos', exercicios: [], pos: [
      { nome: '🔷 Roda (Ab Wheel)' }, { nome: '🔷 Elevação de Pernas Pendurado' }, { nome: '🏃 Cardio — HIIT Esteira', reps: '15min · x' },
    ] }];
    for (const prefs of [{ limitacoes: ['joelho', 'lombar'] }, { nivel: 'iniciante' }, { local: 'casa' }, {}]) {
      expect(servidor.applySafePos(days, prefs)).toEqual(applySafePos(days, prefs));
    }
  });
});
