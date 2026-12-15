import { db } from '../../lib/supabase';
import { parseLocalDate } from '../../lib/utils';
import { t, decimal } from '../../lib/i18n';

// Desafios da comunidade do EAFIT Walk: o time do EAFIT cria um desafio com
// período e meta (passos, km ou número de caminhadas) e quem usa o app entra
// com um toque. O progresso sai das próprias caminhadas, calculado no banco
// (supabase/migrations/20270407010000_walk_community_challenges.sql).

const toChallenge = r => ({
  id: r.wch_id,
  title: r.wch_title,
  description: r.wch_description || '',
  metric: r.wch_metric,
  goal: Number(r.wch_goal) || 0,
  start: r.wch_start,
  end: r.wch_end,
  members: Number(r.wch_members) || 0,
  joined: !!r.wch_joined,
  value: r.wch_value == null ? null : Number(r.wch_value),
  rank: r.wch_rank == null ? null : Number(r.wch_rank),
});

export async function fetchWalkCommunity() {
  const { data, error } = await db.rpc('my_walk_challenges');
  if (error) throw error;
  return (data || []).map(toChallenge);
}

export async function joinWalkCommunity(id) {
  const { error } = await db.rpc('join_walk_challenge', { p_id: id });
  if (error) throw error;
}

export async function leaveWalkCommunity(id) {
  const { error } = await db.rpc('leave_walk_challenge', { p_id: id });
  if (error) throw error;
}

// [{ name, isMe, value, rank }] — os 50 primeiros e, se eu estiver fora, a minha linha.
export async function fetchWalkCommunityRanking(id) {
  const { data, error } = await db.rpc('walk_challenge_ranking', { p_id: id });
  if (error) throw error;
  return (data || []).map(r => ({ name: r.wcr_name, isMe: !!r.wcr_is_me, value: Number(r.wcr_value) || 0, rank: Number(r.wcr_rank) || 0 }));
}

// 'upcoming' (ainda não começou), 'running' ou 'ended'. Datas "YYYY-MM-DD".
export function walkCommunityStatus(c, today) {
  if (c.end < today) return 'ended';
  if (c.start > today) return 'upcoming';
  return 'running';
}

export const walkCommunityDone = c => c.value != null && c.goal > 0 && c.value >= c.goal;

// Fração da meta (0 a 1) para a barra.
export const walkCommunityProgress = c => (c.value != null && c.goal > 0 ? Math.max(0, Math.min(1, c.value / c.goal)) : 0);

// Dias que faltam para o fim, contando hoje (o último dia ainda vale). 0 se acabou.
export function walkCommunityDaysLeft(c, today) {
  const diff = Math.round((parseLocalDate(c.end) - parseLocalDate(today)) / 86400000) + 1;
  return Math.max(0, diff);
}

// Quantidade na unidade do desafio: "120.000 passos", "42,5 km" ou "8" (caminhadas).
export function formatWalkCommunityAmount(metric, value) {
  const v = Math.max(0, Number(value) || 0);
  if (metric === 'km') return t('{v1} km', { v1: decimal((Math.round(v * 10) / 10).toString()) });
  if (metric === 'steps') return t('{n} passos', { n: Math.round(v).toLocaleString('pt-BR') });
  return String(Math.round(v));
}

// Meta por extenso para o cartão: "Meta: 200.000 passos", "Meta: 50 km", "Meta: 20 caminhadas".
export function walkCommunityGoalText(c) {
  if (c.metric === 'walks') return t('Meta: {v1} caminhadas', { v1: Math.round(c.goal) });
  return t('Meta: {v1}', { v1: formatWalkCommunityAmount(c.metric, c.goal) });
}

export function walkCommunityError(err) {
  const msg = String(err?.message || '');
  if (msg.includes('challenge_ended')) return t('Esse desafio já terminou.');
  if (msg.includes('not_found')) return t('Desafio não encontrado.');
  if (msg.includes('blocked')) return t('⚠️ Sua conta não pode entrar em desafios no momento');
  return t('⚠️ Não deu para concluir — tente de novo');
}
