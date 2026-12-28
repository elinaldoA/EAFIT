import { db } from './supabase';
import { addDaysStr } from './community';

// Desafios da comunidade do EAFIT Run (tabela run_challenges): o time cria um
// desafio com período e meta e quem usa o app entra com um toque. O progresso
// sai das corridas de cada um. SQL em
// supabase/migrations/20270301010000_run_community_challenges.sql.

export const METRIC_LABEL = { km: 'Quilômetros', hours: 'Horas de corrida', runs: 'Número de corridas' };
export const METRIC_UNIT = { km: 'km', hours: 'h', runs: 'corridas' };

// O EAFIT Walk usa o mesmo desenho, em tabelas próprias
// (supabase/migrations/20270407010000_walk_community_challenges.sql).
// Cada função abaixo recebe o esporte ('run', 'walk' ou 'ride'); sem ele, vale o Run.
export const SPORTS = {
  run: {
    name: 'Run', table: 'run_challenges', members: 'run_challenge_members', report: 'admin_run_challenge_report',
    labels: METRIC_LABEL, units: METRIC_UNIT, whole: ['runs'], max: 100000, migration: '20270301010000',
    placeholder: { km: '100', hours: '10', runs: '12' },
  },
  walk: {
    name: 'Walk', table: 'walk_challenges', members: 'walk_challenge_members', report: 'admin_walk_challenge_report',
    labels: { steps: 'Passos', km: 'Quilômetros', walks: 'Número de caminhadas' },
    units: { steps: 'passos', km: 'km', walks: 'caminhadas' }, whole: ['steps', 'walks'], max: 10000000, migration: '20270407010000',
    placeholder: { steps: '200000', km: '100', walks: '20' },
  },
  ride: {
    name: 'Bike', table: 'ride_challenges', members: 'ride_challenge_members', report: 'admin_ride_challenge_report',
    labels: { km: 'Quilômetros', elev: 'Metros de subida', rides: 'Número de pedais' },
    units: { km: 'km', elev: 'm', rides: 'pedais' }, whole: ['elev', 'rides'], max: 1000000, migration: '20270502010000',
    placeholder: { km: '200', elev: '3000', rides: '12' },
  },
};
const cfg = sport => SPORTS[sport] || SPORTS.run;
export const defaultMetric = sport => Object.keys(cfg(sport).labels)[0];
export const TITLE_MAX = 60;
export const DESC_MAX = 300;
export const MAX_DAYS = 92;

export const EMPTY_CHALLENGE = { title: '', description: '', metric: 'km', goal: '', start_date: '', end_date: '' };

const num = v => Number(String(v ?? '').trim().replace(',', '.'));

export function toDraft(row) {
  const draft = { ...EMPTY_CHALLENGE };
  for (const k of Object.keys(EMPTY_CHALLENGE)) {
    if (row?.[k] == null) continue;
    draft[k] = String(row[k]).replace('.', k === 'goal' ? ',' : '.');
  }
  if (draft.goal.endsWith(',0')) draft.goal = draft.goal.slice(0, -2);
  return draft;
}

// { ok, errors, value } com os campos no formato da tabela.
export function validateChallenge(draft, sport = 'run') {
  const s = cfg(sport);
  const errors = {};
  const title = String(draft.title || '').trim();
  if (title.length < 3 || title.length > TITLE_MAX) errors.title = `Nome de 3 a ${TITLE_MAX} caracteres.`;
  const description = String(draft.description || '').trim();
  if (description.length > DESC_MAX) errors.description = `Até ${DESC_MAX} caracteres.`;
  if (!s.labels[draft.metric]) errors.metric = 'Escolha o tipo da meta.';
  const goal = num(draft.goal);
  if (!Number.isFinite(goal) || goal <= 0 || goal > s.max) errors.goal = 'Informe uma meta maior que zero.';
  else if (s.whole.includes(draft.metric) && !Number.isInteger(goal)) errors.goal = `${s.labels[draft.metric]} precisa ser um número inteiro.`;
  const start = draft.start_date;
  const end = draft.end_date;
  const isDate = d => /^\d{4}-\d{2}-\d{2}$/.test(d || '');
  if (!isDate(start)) errors.start_date = 'Informe o início.';
  if (!isDate(end)) errors.end_date = 'Informe o fim.';
  if (isDate(start) && isDate(end)) {
    if (end < start) errors.end_date = 'O fim não pode ser antes do início.';
    else if (end > addDaysStr(start, MAX_DAYS)) errors.end_date = `O desafio pode durar até ${MAX_DAYS} dias.`;
  }
  return {
    ok: !Object.keys(errors).length,
    errors,
    value: { title, description: description || null, metric: draft.metric, goal: Math.round(goal * 10) / 10, start_date: start, end_date: end },
  };
}

// 'futuro' | 'ativo' | 'encerrado' (datas "YYYY-MM-DD").
export function challengeSituation(c, today) {
  if (today < c.start_date) return 'futuro';
  if (today > c.end_date) return 'encerrado';
  return 'ativo';
}

// "100 km", "10 h" ou "12 corridas".
export function goalText(c, sport = 'run') {
  const g = Number(c.goal).toLocaleString('pt-BR');
  return `${g} ${cfg(sport).units[c.metric] || ''}`.trim();
}

// Total de uma linha do relatório na unidade do desafio.
export function valueText(metric, value, sport = 'run') {
  const v = Number(value) || 0;
  const s = cfg(sport);
  if (s.whole.includes(metric)) return Math.round(v).toLocaleString('pt-BR');
  return `${(Math.round(v * 10) / 10).toString().replace('.', ',')} ${s.units[metric]}`;
}

export function friendlyChallengeError(err, sport = 'run') {
  if (err?.code === '42P01' || err?.code === 'PGRST202') return `O desafio ainda não existe no banco (aplique a migration ${cfg(sport).migration}).`;
  if (String(err?.message || '').includes('row-level security') || String(err?.message || '').includes('forbidden')) return 'Seu papel não permite gerenciar os desafios.';
  return err?.message || 'Erro desconhecido.';
}

export async function fetchRunChallengesAdmin(sport = 'run') {
  const s = cfg(sport);
  const { data, error } = await db
    .from(s.table)
    .select(`id, title, description, metric, goal, start_date, end_date, active, created_at, ${s.members}(count)`)
    .order('start_date', { ascending: false })
    .limit(200);
  if (error) throw error;
  return (data || []).map(r => ({ ...r, goal: Number(r.goal), members: r[s.members]?.[0]?.count || 0 }));
}

export async function saveRunChallenge(id, value, sport = 'run') {
  const t = cfg(sport).table;
  const query = id ? db.from(t).update(value).eq('id', id) : db.from(t).insert(value);
  const { error } = await query;
  if (error) throw error;
}

export async function setRunChallengeActive(id, active, sport = 'run') {
  const { error } = await db.from(cfg(sport).table).update({ active }).eq('id', id);
  if (error) throw error;
}

export async function deleteRunChallenge(id, sport = 'run') {
  const { error } = await db.from(cfg(sport).table).delete().eq('id', id);
  if (error) throw error;
}

// [{ userId, name, email, value, rank, joinedAt }]
export async function fetchRunChallengeReport(id, sport = 'run') {
  const { data, error } = await db.rpc(cfg(sport).report, { p_id: id });
  if (error) throw error;
  // Colunas do relatório: arc_* (Run), awc_* (Walk) e abc_* (Bike).
  const p = { walk: 'awc_', ride: 'abc_' }[sport] || 'arc_';
  return (data || []).map(r => ({
    userId: r[`${p}user`], name: r[`${p}name`], email: r[`${p}email`], value: Number(r[`${p}value`]) || 0, rank: Number(r[`${p}rank`]) || 0, joinedAt: r[`${p}joined`],
  }));
}

export async function removeRunChallengeMember(challengeId, userId, sport = 'run') {
  const { error } = await db.from(cfg(sport).members).delete().eq('challenge_id', challengeId).eq('user_id', userId);
  if (error) throw error;
}
