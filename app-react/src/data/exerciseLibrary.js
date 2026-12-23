import { db } from '../lib/supabase';
import { exerciseFitsLocal, isRestOrCardioDay } from './workoutAdjustments';

// Isso é espelhado (copiado à mão) em supabase/functions/_shared/exerciseLibrary.ts,
// usado por admin-generate-plan — a Edge Function roda em Deno e não
// compartilha build com o app (ver "Convenções" no README). Se mudar
// FOCO_TO_GRUPOS, allowedNiveis, EQUIPAMENTOS_POR_LOCAL, pickExercisesForFoco ou as constantes abaixo,
// replique a mudança lá também.
import { applyGoalToRow, exerciseFitsLimits, exerciseNeedsBar } from './planPersonalization';

// Mapeia o `foco` (texto exibido no dia do treino) pros grupos musculares de
// public.exercise_library — só cobre os focos de dia de treino de força dos
// 6 templates (workoutTemplates.js); dias de "Cardio Leve / Recuperação",
// "Descanso Total" e os dias de corrida do objetivo `resistencia` ficam de
// fora de propósito (não fazem sentido sorteados de uma lista de exercícios
// de força) e continuam vindo do template estático. A ordem dos grupos importa:
// o primeiro é o principal do dia e recebe o primeiro composto.
export const FOCO_TO_GRUPOS = {
  'Peito / Ombro / Tríceps': ['peito', 'ombro', 'triceps'],
  'Peito / Tríceps': ['peito', 'triceps'],
  'Costas / Bíceps': ['costas', 'biceps'],
  'Pernas / Quadríceps': ['quadriceps'],
  'Superiores / Força': ['peito', 'costas', 'ombro', 'biceps', 'triceps'],
  'Ombro / Força': ['ombro', 'costas'],
  'Posterior / Glúteos': ['posterior_coxa', 'gluteos'],
  'Superiores': ['peito', 'costas', 'ombro', 'biceps', 'triceps'],
  'Força / Estabilidade': ['quadriceps', 'posterior_coxa', 'gluteos'],
};

const TARGET_COUNT = 5;
const COMPOSTO_COUNT = 2;
// Abaixo disso o pool de candidatos é raso demais pra valer a pena sortear
// (ex.: rede lenta trouxe só 1-2 linhas) — melhor manter o template estático
// do que gerar um dia repetitivo.
const MIN_POOL_SIZE = 3;

// Puxar pelo menos tanto quanto empurrar na semana: os dias com costas
// garantem puxada vertical e remada, e têm espaço para mais compostos.
const PUXADA = /^(puxada|pulldown|barra fixa)/i;
const REMADA = /^remada(?! alta)/i;
const DESENVOLVIMENTO = /^desenvolvimento/i;
// Dia "Superiores" (4 dias por semana: cada grupo aparece só duas vezes na
// semana): mais exercícios e, nos compostos, 2 de costas, 1 de peito e 1 de ombro.
const DIA_SUPERIORES = { count: 7, compostoCount: 4, garantir: [PUXADA, REMADA, DESENVOLVIMENTO], garantirIsolado: [/^eleva[cç][aã]o lateral/i] };
const OPCOES_POR_FOCO = {
  'Superiores': DIA_SUPERIORES,
  'Superiores / Força': { count: 6, compostoCount: 4, garantir: [PUXADA, REMADA, DESENVOLVIMENTO] },
  'Costas / Bíceps': { count: 5, compostoCount: 3, garantir: [PUXADA, REMADA] },
  // Sem remada ou puxada aqui, a semana de força empurra mais do que puxa.
  'Ombro / Força': { compostoCount: 3, garantir: [DESENVOLVIMENTO, new RegExp(`${PUXADA.source}|${REMADA.source}`, 'i')] },
};

const NIVEL_ORDER = ['iniciante', 'intermediario', 'avancado'];

// Níveis de exercise_library.nivel_minimo que um usuário do `nivel` dado pode
// receber. Nível ausente/desconhecido conta como intermediário — mesmo padrão
// de applyLevelAdjustment (workoutAdjustments.js) e de admin-generate-plan.
export function allowedNiveis(nivel) {
  const idx = NIVEL_ORDER.indexOf(nivel);
  return NIVEL_ORDER.slice(0, (idx === -1 ? 1 : idx) + 1);
}

// Equipamentos (exercise_library.equipamento) que cada local de treino tem.
// Sem esse filtro o sorteio misturava peso corporal/elástico (um terço da
// biblioteca) no treino de quem vai à academia. Halteres valem em todos.
// Academia de condomínio: halteres, estação com polia (puxada, remada,
// tríceps) e o que se usa no chão — sem barra livre, anilhas nem máquinas
// guiadas (leg press, cadeiras, Smith), que quase nunca existem lá.
export const LOCAIS = ['academia', 'condominio', 'casa'];
export const EQUIPAMENTOS_POR_LOCAL = {
  academia: ['barra', 'halteres', 'máquina', 'polia', 'anilha'],
  condominio: ['halteres', 'polia', 'peso corporal', 'elástico', 'kettlebell', 'caneleira', 'fita de suspensão', 'bola', 'medicine ball'],
  casa: ['peso corporal', 'elástico', 'halteres', 'kettlebell', 'caneleira', 'fita de suspensão', 'bola', 'medicine ball'],
};

// Local ausente/desconhecido conta como academia (perfis de antes do campo).
export function allowedEquipamentos(local) {
  return EQUIPAMENTOS_POR_LOCAL[local] || EQUIPAMENTOS_POR_LOCAL.academia;
}

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Padrões de movimento que não devem aparecer duas vezes no mesmo dia quando há
// alternativa (dois supinos retos, dois agachamentos...).
const PADROES = [
  /^supino reto/i, /^supino inclinado/i, /^supino declinado/i, /^agachamento/i, /^leg press/i,
  /^(afundo|avanço|passada)/i, /^levantamento terra/i, /^(romeno|stiff)/i, /^remada curvada/i,
  /^puxada/i, /^desenvolvimento/i, /^elevação pélvica/i,
];
const padraoDe = (nome) => PADROES.findIndex(re => re.test(nome));

function toExerciseShape(row) {
  return { nome: row.nome, series: row.series, reps: row.reps, descanso: row.descanso, tecnica: row.tecnica, ...(row.tipo && { tipo: row.tipo }), ...(row.teto && { teto: row.teto }) };
}

// Sorteia até `count` exercícios de `candidates` (linhas de exercise_library
// já filtradas pelos grupos do dia e pelo nível), equilibrando entre os grupos:
//   1. até `compostoCount` compostos, um grupo por vez (na ordem de `grupos`);
//   2. pelo menos um exercício de cada grupo que ainda não apareceu (senão um
//      dia "Peito / Ombro / Tríceps" podia sair só com peito);
//   3. completa o total alternando entre os grupos, isolados antes de compostos.
// Nunca repete exercício e nunca retorna menos do que `candidates` permite.
// Sem `grupos`, usa a ordem em que os grupos aparecem em `candidates`.
export function pickExercisesForFoco(candidates, { count = TARGET_COUNT, compostoCount = COMPOSTO_COUNT, grupos, garantir = [], garantirIsolado = [], usados = new Set() } = {}) {
  const groupOf = c => c.grupo_muscular ?? '';
  const order = grupos ?? [...new Set(candidates.map(groupOf))];

  const compostos = new Map(order.map(g => [g, []]));
  const outros = new Map(order.map(g => [g, []]));
  // `usados`: o que já saiu em outro dia da semana vai para o fim da fila.
  shuffle(candidates).sort((a, b) => Number(usados.has(a.nome)) - Number(usados.has(b.nome)) || Number(!!b.principal) - Number(!!a.principal)).forEach(c => {
    const bucket = c.tipo === 'composto' ? compostos : outros;
    if (bucket.has(groupOf(c))) bucket.get(groupOf(c)).push(c);
  });

  const picked = [];
  const pickedNames = new Set();
  const coveredGroups = new Set();
  function take(bucket, grupo) {
    const list = bucket.get(grupo);
    const livres = list.filter(c => !pickedNames.has(c.nome));
    if (!livres.length) return false;
    const padroes = new Set(picked.map(p => padraoDe(p.nome)).filter(p => p >= 0));
    const c = livres.find(x => !padroes.has(padraoDe(x.nome))) ?? livres[0];
    list.splice(list.indexOf(c), 1);
    picked.push(c);
    pickedNames.add(c.nome);
    coveredGroups.add(grupo);
    return true;
  }
  // Uma passada por grupo pegando de `bucket`; repete enquanto alguma rodada
  // conseguir pegar algo e ainda couber mais.
  function roundRobin(bucket, limit) {
    let progressed = true;
    while (progressed && picked.length < limit) {
      progressed = false;
      for (const g of order) {
        if (picked.length >= limit) break;
        if (take(bucket, g)) progressed = true;
      }
    }
  }

  // `garantir`: um composto cujo nome case com cada expressão (o primeiro do sorteio,
  // com os principais na frente), em qualquer grupo do dia; sem candidato, segue.
  for (const re of garantir) {
    if (picked.length >= Math.min(count, compostoCount)) break;
    if (picked.some(p => re.test(p.nome))) continue;
    for (const g of order) {
      const list = compostos.get(g);
      const i = list.findIndex(c => re.test(c.nome) && !pickedNames.has(c.nome));
      if (i === -1) continue;
      const [c] = list.splice(i, 1);
      picked.push(c); pickedNames.add(c.nome); coveredGroups.add(g);
      break;
    }
  }
  roundRobin(compostos, Math.min(count, compostoCount));
  for (const g of order) {
    if (picked.length >= count) break;
    if (!coveredGroups.has(g) && !take(outros, g)) take(compostos, g);
  }
  // `garantirIsolado`: como `garantir`, mas para isolados (ex.: elevação lateral).
  for (const re of garantirIsolado) {
    if (picked.length >= count) break;
    if (picked.some(p => re.test(p.nome))) continue;
    for (const g of order) {
      const list = outros.get(g);
      const i = list.findIndex(c => re.test(c.nome) && !pickedNames.has(c.nome));
      if (i === -1) continue;
      const [c] = list.splice(i, 1);
      picked.push(c); pickedNames.add(c.nome); coveredGroups.add(g);
      break;
    }
  }
  roundRobin(outros, count);
  roundRobin(compostos, count);

  return picked.map(toExerciseShape);
}

// Dia que ficou com os exercícios do template (foco sem mapeamento, pool
// pequeno demais ou biblioteca fora do ar): tira o que o local não comporta
// (barra, máquina, esteira...) e repõe, quando há biblioteca, com exercícios
// do mesmo grupo já filtrados pelo equipamento. O pós-treino do template
// nunca vem da biblioteca, então é filtrado sempre. Se nada sobrar, mantém os
// exercícios originais (dia vazio seria pior).
function fitDayToLocal(day, local, rows, fromLibrary, prefs) {
  if (isRestOrCardioDay(day)) return day;
  const fits = (nome) => exerciseFitsLocal(nome, local, prefs.temBarra) && exerciseFitsLimits(nome, prefs.limitacoes, prefs.idade, prefs);
  const pos = day.pos.filter(p => fits(p.nome));
  if (fromLibrary) return { ...day, pos };
  const keep = day.exercicios.filter(e => fits(e.nome));
  const removed = day.exercicios.length - keep.length;
  if (!removed) return { ...day, pos };
  let exercicios = keep;
  const grupos = FOCO_TO_GRUPOS[day.foco];
  if (grupos) {
    const names = new Set(keep.map(e => e.nome));
    const candidates = rows.filter(r => grupos.includes(r.grupo_muscular) && !names.has(r.nome));
    exercicios = [...keep, ...pickExercisesForFoco(candidates, { count: removed, grupos })];
  }
  // Nada compatível: melhor uma atividade de baixo impacto que repetir o que foi vetado.
  if (!exercicios.length) {
    exercicios = (prefs.limitacoes?.length)
      ? [{ nome: 'Bicicleta ou Natação', series: '-', reps: '30min', descanso: '-', tecnica: 'Intensidade moderada' }]
      : day.exercicios;
  }
  return { ...day, exercicios, pos };
}

function fitDaysToLocal(days, local, rows, prefs, fromLibrary = new Set()) {
  if (local !== 'condominio' && local !== 'casa' && !prefs.limitacoes?.length && !prefs.idade) return days;
  return days.map((d, i) => fitDayToLocal(d, local, rows, fromLibrary.has(i), prefs));
}

async function fetchLibraryRows(grupos, nivel, local) {
  const { data, error } = await db
    .from('exercise_library')
    .select('nome, grupo_muscular, tipo, equipamento, series, reps, descanso, tecnica')
    .in('grupo_muscular', grupos)
    .in('nivel_minimo', allowedNiveis(nivel))
    .in('equipamento', allowedEquipamentos(local))
    .eq('is_post_workout', false);
  if (error) throw error;
  return data || [];
}

// Substitui `exercicios` dos dias de treino de força por uma seleção nova da
// biblioteca, mantendo `pos` (cardio/core do pós-treino) e a estrutura do dia
// intactos. Busca a biblioteca uma vez só (todos os grupos da semana) e
// filtra por nível de experiência (exercise_library.nivel_minimo), pra
// iniciante não receber levantamento livre técnico que LEVEL_EXERCISE_SUBS não
// cobre, e pelos equipamentos do local de treino (allowedEquipamentos). Dias sem mapeamento de foco (rest/cardio-leve/corrida) ou com pool
// insuficiente ficam como vieram do template — mesmo espírito de resiliência
// de fetchBaseTemplate (rede indisponível não quebra a geração, só reduz a
// variedade).
export async function withLibraryExercises(days, nivel, local, prefs = {}) {
  const allGrupos = [...new Set(days.flatMap(d => FOCO_TO_GRUPOS[d.foco] || []))];
  if (!allGrupos.length) return fitDaysToLocal(days, local, [], prefs);

  let rows;
  try {
    rows = (await fetchLibraryRows(allGrupos, nivel, local))
      .filter(r => exerciseFitsLimits(r.nome, prefs.limitacoes, prefs.idade, { nivel, bracket: prefs.bracket })
        && !(local === 'casa' && !prefs.temBarra && exerciseNeedsBar(r.nome)))
      .map(r => applyGoalToRow(r, prefs.meta, nivel));
  } catch (err) {
    console.warn('withLibraryExercises:', err);
    return fitDaysToLocal(days, local, [], prefs);
  }

  const fromLibrary = new Set();
  const usados = new Set();
  const picked = days.map((day, i) => {
    const grupos = FOCO_TO_GRUPOS[day.foco];
    if (!grupos) return day;
    const candidates = rows.filter(r => grupos.includes(r.grupo_muscular));
    if (candidates.length < MIN_POOL_SIZE) return day;
    fromLibrary.add(i);
    const exercicios = pickExercisesForFoco(candidates, { grupos, usados, ...OPCOES_POR_FOCO[day.foco] });
    exercicios.forEach(e => usados.add(e.nome));
    return { ...day, exercicios };
  });
  return fitDaysToLocal(picked, local, rows, prefs, fromLibrary);
}
