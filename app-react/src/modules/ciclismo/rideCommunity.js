import { db } from '../../lib/supabase';
import { parseLocalDate } from '../../lib/utils';
import { t, decimal } from '../../lib/i18n';

// Desafios da comunidade do EAFIT Bike: o time do EAFIT cria um desafio com
// período e meta (km, metros de subida ou número de pedais) e quem usa o app
// entra com um toque. O progresso sai dos próprios pedais, calculado no banco
// (supabase/migrations/20270502010000_bike_community_challenges.sql).

const toChallenge = r => ({
  id: r.bch_id,
  title: r.bch_title,
  description: r.bch_description || '',
  metric: r.bch_metric,
  goal: Number(r.bch_goal) || 0,
  start: r.bch_start,
  end: r.bch_end,
  members: Number(r.bch_members) || 0,
  joined: !!r.bch_joined,
  value: r.bch_value == null ? null : Number(r.bch_value),
  rank: r.bch_rank == null ? null : Number(r.bch_rank),
});

export async function fetchRideCommunity() {
  const { data, error } = await db.rpc('my_ride_challenges');
  if (error) throw error;
  return (data || []).map(toChallenge);
}

export async function joinRideCommunity(id) {
  const { error } = await db.rpc('join_ride_challenge', { p_id: id });
  if (error) throw error;
}

export async function leaveRideCommunity(id) {
  const { error } = await db.rpc('leave_ride_challenge', { p_id: id });
  if (error) throw error;
}

// [{ name, isMe, value, rank }] — os 50 primeiros e, se eu estiver fora, a minha linha.
export async function fetchRideCommunityRanking(id) {
  const { data, error } = await db.rpc('ride_challenge_ranking', { p_id: id });
  if (error) throw error;
  return (data || []).map(r => ({ name: r.bcr_name, isMe: !!r.bcr_is_me, value: Number(r.bcr_value) || 0, rank: Number(r.bcr_rank) || 0 }));
}

// 'upcoming' (ainda não começou), 'running' ou 'ended'. Datas "YYYY-MM-DD".
export function rideCommunityStatus(c, today) {
  if (c.end < today) return 'ended';
  if (c.start > today) return 'upcoming';
  return 'running';
}

export const rideCommunityDone = c => c.value != null && c.goal > 0 && c.value >= c.goal;

// Fração da meta (0 a 1) para a barra.
export const rideCommunityProgress = c => (c.value != null && c.goal > 0 ? Math.max(0, Math.min(1, c.value / c.goal)) : 0);

// Dias que faltam para o fim, contando hoje (o último dia ainda vale). 0 se acabou.
export function rideCommunityDaysLeft(c, today) {
  const diff = Math.round((parseLocalDate(c.end) - parseLocalDate(today)) / 86400000) + 1;
  return Math.max(0, diff);
}

// Quantidade na unidade do desafio: "42,5 km", "1.200 m" (subida) ou "8" (pedais).
export function formatRideCommunityAmount(metric, value) {
  const v = Math.max(0, Number(value) || 0);
  if (metric === 'km') return t('{v1} km', { v1: decimal((Math.round(v * 10) / 10).toString()) });
  if (metric === 'elev') return t('{v1} m de subida', { v1: Math.round(v).toLocaleString('pt-BR') });
  return String(Math.round(v));
}

// Meta por extenso para o cartão: "Meta: 200 km", "Meta: 1.500 m de subida", "Meta: 12 pedais".
export function rideCommunityGoalText(c) {
  if (c.metric === 'rides') return t('Meta: {v1} pedais', { v1: Math.round(c.goal) });
  return t('Meta: {v1}', { v1: formatRideCommunityAmount(c.metric, c.goal) });
}

export function rideCommunityError(err) {
  const msg = String(err?.message || '');
  if (msg.includes('challenge_ended')) return t('Esse desafio já terminou.');
  if (msg.includes('not_found')) return t('Desafio não encontrado.');
  if (msg.includes('blocked')) return t('⚠️ Sua conta não pode entrar em desafios no momento');
  return t('⚠️ Não deu para concluir — tente de novo');
}
