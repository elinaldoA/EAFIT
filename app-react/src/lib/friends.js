import { db } from './supabase';
import { trackFeature } from './tracking';
import { FRIEND_INVITE_URL } from './links';

import { t } from './i18n';
export const REACTIONS = ['💪', '🔥', '👏'];

const ERRORS = {
  invalid_code: t('Código não encontrado. Confira com seu amigo.'),
  self_code: t('Esse é o seu próprio código.'),
  too_many_requests: t('Você já tem 20 pedidos pendentes. Aguarde alguém aceitar.'),
  too_many_friends: t('Você chegou ao limite de 100 amigos.'),
  not_authorized: t('Sem permissão para essa ação.'),
  nudges_off: t('Esse amigo não recebe cutucadas.'),
  friend_paused: t('Esse amigo está em pausa. Deixa ele descansar. 😴'),
  already_trained: t('Esse amigo já treinou hoje. 💪'),
  already_nudged: t('Você já cutucou esse amigo hoje.'),
  too_many_nudges: t('Você já fez 5 cutucadas hoje. Amanhã tem mais.'),
};

export function friendlyFriendError(err) {
  const msg = String(err?.message || '');
  const key = Object.keys(ERRORS).find(k => msg.includes(k));
  return key ? ERRORS[key] : t('Não foi possível concluir. Tente de novo.');
}

export function normalizeFriendCode(raw) {
  return String(raw || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function friendInviteText(code) {
  return t('Bora treinar juntos? 💪 Me adiciona no EAFIT com o código {code} (Dashboard → Amigos) e a gente disputa o ranking da semana. Ainda não tem o app? Baixe: {url}', { code, url: FRIEND_INVITE_URL });
}

// Manda o convite com o código pelo compartilhar do sistema ou, sem ele, copia.
// 'shared' | 'copied' | 'cancelled' (fechou o menu) | 'failed'.
export async function shareFriendCode(code) {
  const text = friendInviteText(code);
  try {
    if (navigator.share) {
      await navigator.share({ title: 'EAFIT', text });
      return 'shared';
    }
    await navigator.clipboard.writeText(text);
    return 'copied';
  } catch (err) {
    return err?.name === 'AbortError' ? 'cancelled' : 'failed';
  }
}

export async function fetchMyFriendProfile() {
  const { data, error } = await db.rpc('my_friend_profile');
  if (error) throw error;
  const row = Array.isArray(data) ? data[0] : data;
  return { code: row.fp_code, share: row.fp_share };
}

export async function setShareActivity(share) {
  const { error } = await db.rpc('set_share_activity', { p_share: share });
  if (error) throw error;
}

// 'sent' | 'accepted' | 'already'
export async function requestFriend(code) {
  trackFeature('friends');
  const { data, error } = await db.rpc('request_friend', { p_code: code });
  if (error) throw error;
  return data;
}

export async function respondFriend(id, accept) {
  trackFeature('friends');
  const { error } = await db.rpc('respond_friend', { p_id: id, p_accept: accept });
  if (error) throw error;
}

export async function removeFriendship(id) {
  const { error } = await db.rpc('remove_friendship', { p_id: id });
  if (error) throw error;
}

// status: 'friend' | 'incoming' | 'outgoing'; week = dias treinados em 7 dias
// (null quando o amigo não compartilha).
export async function fetchMyFriends() {
  const { data, error } = await db.rpc('my_friends');
  if (error) throw error;
  return (data || []).map(r => ({ id: r.fr_id, name: r.fr_name, status: r.fr_status, week: r.fr_week }));
}

export async function fetchFeed(limit = 30) {
  const { data, error } = await db.rpc('friend_feed', { p_limit: limit });
  if (error) throw error;
  return (data || []).map(r => ({
    id: r.fd_id, name: r.fd_name, isMe: r.fd_is_me, kind: r.fd_kind, title: r.fd_title,
    detail: r.fd_detail, at: r.fd_at, counts: r.fd_counts || {}, mine: r.fd_mine || null,
  }));
}

// Cutuca um amigo ("bora treinar?"): a RPC valida e grava; o push sai pela edge function, em melhor esforço.
export async function nudgeFriend(friendshipId) {
  const { error } = await db.rpc('nudge_friend', { p_id: friendshipId });
  if (error) throw error;
  trackFeature('friend_nudge');
  try { await db.functions.invoke('friend-nudge-push', { body: {} }); } catch { /* o push é só um aviso */ }
}

export async function reactToEvent(eventId, emoji) {
  trackFeature('friends');
  const { error } = await db.rpc('react_to_event', { p_event: eventId, p_emoji: emoji });
  if (error) throw error;
}

// Denúncia de uma publicação de amigo (vai para Comunidade → Moderação no painel).
export const REPORT_REASONS = ['ofensivo', 'spam', 'falso', 'outro'];

export async function reportFeedEvent(eventId, reason) {
  const { error } = await db.rpc('report_feed_event', { p_event: eventId, p_reason: reason, p_note: null });
  if (error) throw error;
}

// Publica no feed dos amigos. Não bloqueia nem quebra o fluxo do treino: sem
// internet ou com o compartilhamento desligado, simplesmente não aparece.
export function postActivity(kind, title, detail = null) {
  if (!canPost(kind)) return;
  db.rpc('post_activity', { p_kind: kind, p_title: title, p_detail: detail })
    .then(({ error }) => { if (error) console.error('post_activity:', error); })
    .catch(err => console.error('post_activity:', err));
}

// O que a pessoa deixa aparecer no feed (além do liga/desliga geral do servidor): treinos
// concluídos (a sequência sai junto, o servidor a publica com o treino) e recordes. Fica na
// conta (friendShare) e é copiada para o aparelho, que é quem decide antes de publicar.
const SHARE_KEY = 'friend_share_kinds';
export function readShareKinds(md = {}) {
  const s = md?.friendShare;
  return { workouts: s?.workouts !== false, records: s?.records !== false };
}
export function syncShareKinds(md) {
  try { localStorage.setItem(SHARE_KEY, JSON.stringify(readShareKinds(md))); } catch { /* sem storage: vale o padrão */ }
}
function canPost(kind) {
  let kinds = { workouts: true, records: true };
  try { kinds = { ...kinds, ...JSON.parse(localStorage.getItem(SHARE_KEY) || '{}') }; } catch { /* valores padrão */ }
  if (kind === 'treino' || kind === 'sequencia') return kinds.workouts !== false;
  if (kind === 'recorde') return kinds.records !== false;
  return true;
}

export const KIND_ICON = { treino: '✅', recorde: '🏆', sequencia: '🔥' };

// Ranking por período e métrica (a partir da migration de métricas). Devolve [{ name, score, isMe }].
export const RANK_PERIODS = ['semana', 'mes'];
export const RANK_METRICS = ['dias', 'volume', 'sequencia'];
export async function fetchFriendLeaderboard(period, metric) {
  const { data, error } = await db.rpc('friend_leaderboard', { p_period: period, p_metric: metric });
  if (error) throw error;
  return (data || []).map(r => ({ name: r.lb_is_me ? t('Você') : r.lb_name, score: r.lb_score, isMe: r.lb_is_me }));
}

// Ordena e dá posição; empate divide a mesma posição.
export function rankScores(rows) {
  const sorted = [...rows].sort((a, b) => b.score - a.score || Number(b.isMe) - Number(a.isMe) || a.name.localeCompare(b.name));
  let rank = 0;
  return sorted.map((r, i) => {
    if (i === 0 || r.score !== sorted[i - 1].score) rank = i + 1;
    return { ...r, rank };
  });
}

// Ranking semanal entre amigos: quem compartilha, por dias treinados; empate
// divide a mesma posição. Inclui o próprio usuário (myWeek = seus dias).
export function weeklyRanking(friends, myWeek) {
  const rows = [
    { name: t('Você'), week: myWeek, isMe: true },
    ...friends.filter(f => f.status === 'friend' && f.week !== null).map(f => ({ name: f.name, week: f.week, isMe: false })),
  ].sort((a, b) => b.week - a.week || Number(b.isMe) - Number(a.isMe) || a.name.localeCompare(b.name));
  let rank = 0;
  return rows.map((r, i) => {
    if (i === 0 || r.week !== rows[i - 1].week) rank = i + 1;
    return { ...r, rank };
  });
}
