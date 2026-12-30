import { db } from './supabase';
import { trackFeature } from './tracking';

import { t, nDias, locale } from './i18n';
export const TITLE_MIN = 3;
export const TITLE_MAX = 50;
export const MAX_DAYS = 60;
export const DURATION_OPTIONS = [7, 14, 30];

// O que o placar mede: dias treinados (o padrão de sempre), volume levantado ou a maior sequência.
// Meta coletiva (opcional) só existe para dias e volume.
export const METRICS = ['dias', 'volume', 'sequencia'];
export const TEAM_GOAL_MAX = 1000000;
export const METRIC_INFO = {
  dias: { label: () => t('Mais dias treinados'), unit: () => t('dias'), team: true },
  volume: { label: () => t('Mais volume levantado (kg)'), unit: () => 'kg', team: true },
  sequencia: { label: () => t('Maior sequência de dias seguidos'), unit: () => t('dias seguidos'), team: false },
};

// Pontuação com a unidade da métrica: "5 dias", "12.500 kg", "4 dias seguidos".
export function formatScore(metric, score) {
  const n = Number(score) || 0;
  if (metric === 'volume') return `${n.toLocaleString(locale)} kg`;
  if (metric === 'sequencia') return `${n} ${n === 1 ? t('dia seguido') : t('dias seguidos')}`;
  return nDias(n);
}

// Quanto da meta do grupo já foi: 0 a 100 (null sem meta).
export function teamProgress(c) {
  if (!c?.teamGoal) return null;
  return Math.min(100, Math.round(((c.teamTotal || 0) / c.teamGoal) * 100));
}

const ERRORS = {
  invalid_code: t('Código não encontrado. Confira com quem te convidou.'),
  too_many_attempts: t('Muitas tentativas com código errado. Tente de novo mais tarde.'),
  challenge_ended: t('Esse desafio já terminou.'),
  no_recipients: t('Nenhum aluno vinculado para participar.'),
  not_authorized: t('Sem permissão para essa ação.'),
  challenge_full: t('Esse desafio já está com 20 participantes.'),
  too_many_challenges: t('Você já tem 5 desafios em andamento. Aguarde algum terminar.'),
};

export function friendlyChallengeError(err) {
  const msg = String(err?.message || '');
  const key = Object.keys(ERRORS).find(k => msg.includes(k));
  return key ? ERRORS[key] : t('Não foi possível concluir. Tente de novo.');
}

export function normalizeCode(raw) {
  return String(raw || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function addDaysStr(dateStr, n) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

// Valida o formulário de criação. Período: começa hoje, dura `days` dias.
export function validateChallenge(title, days, { metric = 'dias', teamGoal = '' } = {}) {
  const name = String(title || '').trim();
  if (name.length < TITLE_MIN) return { ok: false, error: t('Dê um nome com pelo menos {TITLE_MIN} letras.', { TITLE_MIN }) };
  if (name.length > TITLE_MAX) return { ok: false, error: t('Nome com no máximo {TITLE_MAX} letras.', { TITLE_MAX }) };
  if (!Number.isInteger(days) || days < 1 || days > MAX_DAYS) return { ok: false, error: t('Duração inválida.') };
  if (!METRICS.includes(metric)) return { ok: false, error: t('Escolha o que o placar mede.') };
  const raw = String(teamGoal ?? '').trim();
  if (raw === '') return { ok: true, title: name, metric, teamGoal: null };
  const goal = Number(raw);
  if (!METRIC_INFO[metric].team) return { ok: false, error: t('Meta do grupo só vale para dias ou volume.') };
  if (!Number.isInteger(goal) || goal < 1 || goal > TEAM_GOAL_MAX) return { ok: false, error: t('Meta do grupo: um número de 1 a {max}.', { max: TEAM_GOAL_MAX.toLocaleString(locale) }) };
  return { ok: true, title: name, metric, teamGoal: goal };
}

// 'futuro' | 'ativo' | 'encerrado' (datas YYYY-MM-DD, comparação lexical vale).
export function challengeStatus(c, today) {
  if (today < c.start_date) return 'futuro';
  if (today > c.end_date) return 'encerrado';
  return 'ativo';
}

export function daysLeft(c, today) {
  const [y1, m1, d1] = today.split('-').map(Number);
  const [y2, m2, d2] = c.end_date.split('-').map(Number);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86400000);
}

// Recado que avisa a turma de um desafio criado pelo personal.
export function classChallengeMessage(title, endDate) {
  const [, m, d] = endDate.split('-');
  return t('Novo desafio da turma: "{title}", até {d}/{m}. Vence quem treinar mais dias! Acompanhe em Dashboard → Amigos → Desafios.', { title, d, m });
}

export function inviteText(c) {
  return t('Bora treinar juntos? Entra no desafio "{title}" no meu app de treino com o código {invite_code} (Dashboard → Amigos → Desafios).', { title: c.title, invite_code: c.invite_code });
}

function mapChallenge(r) {
  return {
    id: r.ch_id, title: r.ch_title, invite_code: r.ch_code,
    start_date: r.ch_start, end_date: r.ch_end,
    members: Number(r.ch_members), score: r.ch_score, rank: r.ch_rank,
    // Colunas da migration de métricas; sem ela, desafio de dias e sem meta do grupo.
    metric: r.ch_metric || 'dias', teamGoal: r.ch_team_goal ?? null, teamTotal: r.ch_team_total ?? 0,
  };
}

export async function fetchMyChallenges() {
  const { data, error } = await db.rpc('my_challenges');
  if (error) throw error;
  return (data || []).map(mapChallenge);
}

// Desafios oficiais do EAFIT abertos em que a pessoa ainda não entrou.
export async function fetchOfficialChallenges() {
  const { data, error } = await db.rpc('official_challenges');
  if (error) throw error;
  return (data || []).map(r => ({
    id: r.oc_id, title: r.oc_title, invite_code: r.oc_code,
    start_date: r.oc_start, end_date: r.oc_end, members: Number(r.oc_members),
  }));
}

export async function createChallenge(title, start, end, { metric = 'dias', teamGoal = null } = {}) {
  trackFeature('challenges');
  // Desafio de dias e sem meta do grupo segue pela função de sempre.
  const plain = metric === 'dias' && !teamGoal;
  const { data, error } = plain
    ? await db.rpc('create_challenge', { p_title: title, p_start: start, p_end: end })
    : await db.rpc('create_challenge_v2', { p_title: title, p_start: start, p_end: end, p_metric: metric, p_team_goal: teamGoal });
  if (error) throw error;
  return data;
}

// Personal: cria o desafio e coloca os alunos ativos (clientIds vazio = todos).
export async function createClassChallenge(title, start, end, clientIds) {
  const { data, error } = await db.rpc('trainer_create_challenge', {
    p_title: title, p_start: start, p_end: end, p_clients: clientIds && clientIds.length ? clientIds : null,
  });
  if (error) throw error;
  return data;
}

export async function deleteClassChallenge(id) {
  const { error } = await db.rpc('trainer_delete_challenge', { p_id: id });
  if (error) throw error;
}

export async function joinChallenge(code) {
  trackFeature('challenges');
  const { data, error } = await db.rpc('join_challenge', { p_code: code });
  if (error) throw error;
  return data;
}

export async function leaveChallenge(id) {
  const { error } = await db.rpc('leave_challenge', { p_id: id });
  if (error) throw error;
}

export async function fetchLeaderboard(id) {
  const { data, error } = await db.rpc('challenge_leaderboard', { p_id: id });
  if (error) throw error;
  return (data || []).map(r => ({ name: r.lb_name, score: r.lb_score, rank: r.lb_rank, isMe: r.lb_is_me }));
}
