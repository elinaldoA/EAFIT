import { db } from './supabase';

import { locale, t } from './i18n';
import { FEEDBACK_REPLY_TITLE, NAV_TARGETS, kindTargetKey } from './pushTarget';
// Central de avisos: o que o admin enviou e as notificações automáticas, para
// reler dentro do app mesmo sem push (tabela user_notifications, só leitura
// para o aluno; marcar como lido é pela RPC). O sino mostra só os não lidos:
// marcou como lido, sai da lista. A exportação de dados pede todos.
export const INBOX_PAGE = 30;

// Recados da equipe para embaixadores e influenciadores (kind 'embaixador' ou
// 'influenciador') ficam na aba Recados do modo do programa, não no sino; a
// exportação leva tudo. Cada conta tem um só papel, então os dois kinds juntos
// são sempre os recados dela.
export const PROGRAM_MESSAGE_KINDS = ['embaixador', 'influenciador'];

const INBOX_COLUMNS = 'id, kind, title, body, created_at, read_at';

function inboxQuery(columns, limit, unreadOnly) {
  let query = db.from('user_notifications').select(columns);
  if (unreadOnly) query = query.is('read_at', null).not('kind', 'in', `(${PROGRAM_MESSAGE_KINDS.join(',')})`);
  return query.order('created_at', { ascending: false }).limit(limit);
}

// Coluna `data` (jsonb) leva os dados que o app traduz (CREF, motivo da recusa).
// Em ambiente sem a migration a coluna não existe: refaz a consulta sem ela em
// vez de derrubar o sino (42703 no Postgres, PGRST204/PGRST200 no PostgREST).
const MISSING_COLUMN = /42703|PGRST20\d|column/i;

export async function fetchInbox(limit = INBOX_PAGE, { unreadOnly = true } = {}) {
  let { data, error } = await inboxQuery(`${INBOX_COLUMNS}, data`, limit, unreadOnly);
  if (error && MISSING_COLUMN.test(`${error.code || ''} ${error.message || ''}`)) {
    ({ data, error } = await inboxQuery(INBOX_COLUMNS, limit, unreadOnly));
  }
  if (error) throw error;
  return data || [];
}

// Aba Recados do modo do programa: lidos e não lidos, mais novos primeiro.
export async function fetchProgramMessages(limit = INBOX_PAGE) {
  const { data, error } = await db.from('user_notifications')
    .select('id, title, body, created_at, read_at')
    .in('kind', PROGRAM_MESSAGE_KINDS)
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw error;
  return data || [];
}

export async function countUnreadProgramMessages() {
  const { count, error } = await db.from('user_notifications')
    .select('id', { count: 'exact', head: true })
    .in('kind', PROGRAM_MESSAGE_KINDS)
    .is('read_at', null);
  if (error) throw error;
  return count || 0;
}

export async function markInboxRead() {
  const { error } = await db.rpc('mark_notifications_read');
  if (error) throw error;
}

// Um aviso só (supabase/migrations/20261030010000_notification_read_one.sql).
export async function markInboxItemRead(id) {
  const { error } = await db.rpc('mark_notification_read', { p_id: id });
  if (error) throw error;
}

const TARGET_LABELS = {
  feedback: t('Ver resposta'),
  amigos: t('Abrir Amigos'),
  nutricao: t('Abrir Nutrição'),
  peso: t('Abrir peso e fotos'),
  recordes: t('Ver histórico de dores'),
  treino: t('Ir para o treino'),
  semana: t('Ver minha semana'),
  corrida: t('Ver minha semana de corrida'),
  gravar: t('Gravar uma corrida'),
  caminhar: t('Registrar uma caminhada'),
  pedalar: t('Gravar um pedal'),
  desafios: t('Ver desafios'),
  personal_alunos: t('Abrir o modo Personal'),
  personal_pedido: t('Abrir meu pedido de personal'),
};

const KIND_TARGET_LABELS = {
  run_comment: t('Ver corrida'),
  run_kudos: t('Ver corrida'),
  club_join: t('Ver clubes'),
  club_owner: t('Ver clubes'),
  club_closed: t('Ver clubes'),
  club_goal: t('Ver clubes'),
  walk_week: t('Ver minha semana de caminhada'),
  walk_goal: t('Ver minha semana de caminhada'),
  bike_week: t('Ver minha semana de pedal'),
  bike_goal: t('Ver minha semana de pedal'),
};

// Pra onde o aviso leva (destino de lib/pushTarget.js + o texto do link) ou
// null quando é só um comunicado, sem tela associada.
export function inboxTarget(item) {
  if (!item) return null;
  const key = item.kind === 'aviso'
    ? (item.title === FEEDBACK_REPLY_TITLE ? 'feedback' : null)
    : kindTargetKey(item.kind);
  // Os resumos da semana abrem a mesma aba Início, mas cada módulo tem o seu texto.
  return key ? { ...NAV_TARGETS[key], label: KIND_TARGET_LABELS[item.kind] || TARGET_LABELS[key] } : null;
}

// Título e corpo do aviso. Os de resultado do pedido de personal chegam com
// kind + data (o banco guarda só um texto em português de reserva): traduz no
// idioma do app na hora de exibir. O motivo da recusa é texto livre do admin e
// entra como veio. Outros kinds, ou data ausente, mostram o texto do banco.
export function inboxText(item) {
  const title = item?.title ?? '';
  const body = item?.body ?? '';
  const data = item?.data && typeof item.data === 'object' ? item.data : null;
  if ((item?.kind === 'run_comment' || item?.kind === 'run_kudos') && data?.name) {
    const run = data.run || t('Corrida');
    return item.kind === 'run_kudos'
      ? { title: t('👏 {name} aplaudiu sua corrida', { name: data.name }), body: run }
      : { title: t('💬 {name} comentou na sua corrida', { name: data.name }), body: `${run}: ${data.comment || ''}` };
  }
  if (item?.kind?.startsWith('club_') && data?.club) {
    const { name, club, goal } = data;
    if (item.kind === 'club_join') return { title: t('🏃 {name} entrou no clube {club}', { name, club }), body: t('Veja o ranking do clube na aba Desafios.') };
    if (item.kind === 'club_owner') return { title: t('👑 Você agora cuida do clube {club}', { club }), body: t('{name} saiu e passou o clube para você.', { name }) };
    if (item.kind === 'club_closed') return { title: t('O clube {club} foi encerrado', { club }), body: t('{name} encerrou o clube.', { name }) };
    if (item.kind === 'club_goal') return { title: t('🎉 O clube {club} bateu a meta do mês!', { club }), body: t('{goal} km juntos. Parabéns!', { goal }) };
  }
  if (item?.kind === 'trainer_approved') {
    const cref = typeof data?.cref === 'string' ? data.cref.trim() : '';
    return {
      title: t('✅ Seu acesso de personal foi liberado'),
      body: cref
        ? `${t('Agora você pode usar o modo Personal.')} ${t('CREF confirmado: {cref}.', { cref })}`
        : t('Agora você pode usar o modo Personal.'),
    };
  }
  if (item?.kind === 'trainer_rejected' && data) {
    const reason = typeof data.reason === 'string' ? data.reason.trim() : '';
    const retry = t('Você pode enviar um novo pedido em Perfil → Sou personal trainer.');
    return {
      title: t('Seu pedido de personal não foi aprovado'),
      body: reason ? `${t('Motivo:')} ${reason} ${retry}` : `${t('Não conseguimos confirmar seu pedido.')} ${retry}`,
    };
  }
  return { title, body };
}

// "agora", "há 5 min", "há 3 h", "ontem" ou a data.
export function timeAgo(iso, now = Date.now()) {
  const diff = Math.max(0, now - new Date(iso).getTime());
  const min = Math.floor(diff / 60000);
  if (min < 1) return t('agora');
  if (min < 60) return t('há {min} min', { min });
  const h = Math.floor(min / 60);
  if (h < 24) return t('há {h} h', { h });
  const d = Math.floor(h / 24);
  if (d === 1) return t('ontem');
  if (d < 7) return t('há {d} dias', { d });
  return new Date(iso).toLocaleDateString(locale);
}
