// PORT literal de app-react/src/data/exerciseLibrary.js — mesmo motivo da
// duplicação de _shared/workoutAdjustments.ts (app-react e Edge Functions não
// compartilham build). Usado por admin-generate-plan/index.ts. Se
// exerciseLibrary.js mudar — sobretudo FOCO_TO_GRUPOS, allowedNiveis, EQUIPAMENTOS_POR_LOCAL,
// pickExercisesForFoco ou as constantes — espelhar aqui também.
// exerciseLibrary.test.ts cobre este arquivo isoladamente.
import { exerciseFitsLocal, isRestOrCardioDay, type Day, type Exercise } from './workoutAdjustments.ts';

export type LibraryRow = Exercise & { grupo_muscular?: string; tipo: string; equipamento?: string; principal?: boolean };

// Cliente mínimo que precisamos do supabase-js — recebido por parâmetro pra
// função não depender de variáveis de ambiente (e ficar testável).
type LibraryQuery = {
  in(col: string, values: string[]): LibraryQuery;
  eq(col: string, value: unknown): LibraryQuery;
} & PromiseLike<{ data: LibraryRow[] | null; error: unknown }>;
export type LibraryClient = { from(table: string): { select(cols: string): LibraryQuery } };
import { applyGoalToRow, exerciseFitsLimits, exerciseNeedsBar } from './planPersonalization.ts';

export type PlanPrefs = { meta?: string; limitacoes?: string[]; idade?: unknown; nivel?: string; bracket?: string; temBarra?: boolean };

export const FOCO_TO_GRUPOS: Record<string, string[]> = {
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
const MIN_POOL_SIZE = 3;

// Puxar pelo menos tanto quanto empurrar na semana: os dias com costas
// garantem puxada vertical e remada, e têm espaço para mais compostos.
const PUXADA = /^(puxada|pulldown|barra fixa)/i;
const REMADA = /^remada(?! alta)/i;
const DESENVOLVIMENTO = /^desenvolvimento/i;
// Dia "Superiores" (4 dias por semana: cada grupo aparece só duas vezes na
// semana): mais exercícios e, nos compostos, 2 de costas, 1 de peito e 1 de ombro.
const DIA_SUPERIORES = { count: 7, compostoCount: 4, garantir: [PUXADA, REMADA, DESENVOLVIMENTO], garantirIsolado: [/^eleva[cç][aã]o lateral/i] };
const OPCOES_POR_FOCO: Record<string, { count?: number; compostoCount?: number; garantir?: RegExp[]; garantirIsolado?: RegExp[] }> = {
  'Superiores': DIA_SUPERIORES,
  'Superiores / Força': { count: 6, compostoCount: 4, garantir: [PUXADA, REMADA, DESENVOLVIMENTO] },
  'Costas / Bíceps': { count: 5, compostoCount: 3, garantir: [PUXADA, REMADA] },
  // Sem remada ou puxada aqui, a semana de força empurra mais do que puxa.
  'Ombro / Força': { compostoCount: 3, garantir: [DESENVOLVIMENTO, new RegExp(`${PUXADA.source}|${REMADA.source}`, 'i')] },
};

const NIVEL_ORDER = ['iniciante', 'intermediario', 'avancado'];

export function allowedNiveis(nivel: string | undefined): string[] {
  const idx = NIVEL_ORDER.indexOf(nivel ?? '');
  return NIVEL_ORDER.slice(0, (idx === -1 ? 1 : idx) + 1);
}

export const EQUIPAMENTOS_POR_LOCAL: Record<string, string[]> = {
  academia: ['barra', 'halteres', 'máquina', 'polia', 'anilha'],
  condominio: ['halteres', 'polia', 'peso corporal', 'elástico', 'kettlebell', 'caneleira', 'fita de suspensão', 'bola', 'medicine ball'],
  casa: ['peso corporal', 'elástico', 'halteres', 'kettlebell', 'caneleira', 'fita de suspensão', 'bola', 'medicine ball'],
};

export function allowedEquipamentos(local: string | undefined): string[] {
  return EQUIPAMENTOS_POR_LOCAL[local ?? ''] || EQUIPAMENTOS_POR_LOCAL.academia;
}

function shuffle<T>(arr: T[]): T[] {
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
const padraoDe = (nome: string) => PADROES.findIndex(re => re.test(nome));

function toExerciseShape(row: LibraryRow): Exercise {
  const { teto } = row as LibraryRow & { teto?: number };
  return { nome: row.nome, series: row.series, reps: row.reps, descanso: row.descanso, tecnica: row.tecnica, ...(row.tipo ? { tipo: row.tipo } : {}), ...(teto ? { teto } : {}) };
}

export function pickExercisesForFoco(
  candidates: LibraryRow[],
  { count = TARGET_COUNT, compostoCount = COMPOSTO_COUNT, grupos, garantir = [], garantirIsolado = [], usados = new Set<string>() }: { count?: number; compostoCount?: number; grupos?: string[]; garantir?: RegExp[]; garantirIsolado?: RegExp[]; usados?: Set<string> } = {},
): Exercise[] {
  const groupOf = (c: LibraryRow) => c.grupo_muscular ?? '';
  const order = grupos ?? [...new Set(candidates.map(groupOf))];

  const compostos = new Map<string, LibraryRow[]>(order.map(g => [g, []]));
  const outros = new Map<string, LibraryRow[]>(order.map(g => [g, []]));
  // `usados`: o que já saiu em outro dia da semana vai para o fim da fila.
  shuffle(candidates).sort((a, b) => Number(usados.has(a.nome)) - Number(usados.has(b.nome)) || Number(!!b.principal) - Number(!!a.principal)).forEach(c => {
    const bucket = c.tipo === 'composto' ? compostos : outros;
    if (bucket.has(groupOf(c))) bucket.get(groupOf(c))!.push(c);
  });

  const picked: LibraryRow[] = [];
  const pickedNames = new Set<string>();
  const coveredGroups = new Set<string>();
  function take(bucket: Map<string, LibraryRow[]>, grupo: string): boolean {
    const list = bucket.get(grupo)!;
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
  function roundRobin(bucket: Map<string, LibraryRow[]>, limit: number) {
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
      const list = compostos.get(g)!;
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
      const list = outros.get(g)!;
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

function fitDayToLocal(day: Day, local: string | undefined, rows: LibraryRow[], fromLibrary: boolean, prefs: PlanPrefs): Day {
  if (isRestOrCardioDay(day)) return day;
  const fits = (nome: string) => exerciseFitsLocal(nome, local, prefs.temBarra) && exerciseFitsLimits(nome, prefs.limitacoes, prefs.idade, prefs);
  const pos = day.pos.filter(p => fits(p.nome));
  if (fromLibrary) return { ...day, pos };
  const keep = day.exercicios.filter(e => fits(e.nome));
  const removed = day.exercicios.length - keep.length;
  if (!removed) return { ...day, pos };
  let exercicios = keep;
  const grupos = FOCO_TO_GRUPOS[day.foco];
  if (grupos) {
    const names = new Set(keep.map(e => e.nome));
    const candidates = rows.filter(r => grupos.includes(r.grupo_muscular ?? '') && !names.has(r.nome));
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

function fitDaysToLocal(days: Day[], local: string | undefined, rows: LibraryRow[], prefs: PlanPrefs, fromLibrary: Set<number> = new Set()): Day[] {
  if (local !== 'condominio' && local !== 'casa' && !prefs.limitacoes?.length && !prefs.idade) return days;
  return days.map((d, i) => fitDayToLocal(d, local, rows, fromLibrary.has(i), prefs));
}

export async function withLibraryExercises(client: LibraryClient, days: Day[], nivel: string | undefined, local?: string, prefs: PlanPrefs = {}): Promise<Day[]> {
  const allGrupos = [...new Set(days.flatMap(d => FOCO_TO_GRUPOS[d.foco] || []))];
  if (!allGrupos.length) return fitDaysToLocal(days, local, [], prefs);

  let rows: LibraryRow[];
  try {
    const { data, error } = await client
      .from('exercise_library')
      .select('nome, grupo_muscular, tipo, equipamento, series, reps, descanso, tecnica')
      .in('grupo_muscular', allGrupos)
      .in('nivel_minimo', allowedNiveis(nivel))
      .in('equipamento', allowedEquipamentos(local))
      .eq('is_post_workout', false);
    if (error) throw error;
    rows = data || [];
    rows = rows
      .filter(r => exerciseFitsLimits(r.nome, prefs.limitacoes, prefs.idade, { nivel, bracket: prefs.bracket })
        && !(local === 'casa' && !prefs.temBarra && exerciseNeedsBar(r.nome)))
      .map(r => applyGoalToRow(r, prefs.meta, nivel));
  } catch (err) {
    console.warn('withLibraryExercises:', err);
    return fitDaysToLocal(days, local, [], prefs);
  }

  const fromLibrary = new Set<number>();
  const usados = new Set<string>();
  const picked = days.map((day, i) => {
    const grupos = FOCO_TO_GRUPOS[day.foco];
    if (!grupos) return day;
    const candidates = rows.filter(r => grupos.includes(r.grupo_muscular ?? ''));
    if (candidates.length < MIN_POOL_SIZE) return day;
    fromLibrary.add(i);
    const exercicios = pickExercisesForFoco(candidates, { grupos, usados, ...OPCOES_POR_FOCO[day.foco] });
    exercicios.forEach(e => usados.add(e.nome));
    return { ...day, exercicios };
  });
  return fitDaysToLocal(picked, local, rows, prefs, fromLibrary);
}
