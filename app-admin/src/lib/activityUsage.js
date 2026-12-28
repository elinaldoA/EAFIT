import { db } from './supabase';

// Controle de uso do app (admin_usage_status e admin_activity_feed, ver
// supabase/migrations/20270425010000_admin_activity_usage.sql).

export const PAGE_SIZE = 50;
export const DAY_OPTIONS = [7, 14, 30, 90];

export const STATUS_LABELS = { ativo: 'Usando', parado: 'Parou', nunca: 'Nunca registrou' };
export const STATUS_BADGE = { ativo: 'badge--ok', parado: 'badge--warning', nunca: '' };
export const KIND_LABELS = { treino: 'Treino', corrida: 'Corrida', caminhada: 'Caminhada', pedal: 'Pedal' };

const RUN_KIND_LABELS = {
  livre: 'Livre', leve: 'Leve', longao: 'Longão', intervalado: 'Intervalado',
  ritmo: 'Ritmo', corre_caminha: 'Corre e caminha', prova: 'Prova',
  // Tipos de pedal (rides.ride_type).
  estrada: 'Estrada', urbano: 'Urbano', trilha: 'Trilha',
};

async function call(fn, args, { days, search, page, pageSize }) {
  const { data, error } = await db.rpc(fn, {
    p_days: days,
    ...args,
    p_search: search || null,
    p_limit: pageSize,
    p_offset: page * pageSize,
  });
  if (error) throw error;
  return { rows: data?.rows || [], total: Number(data?.total || 0), summary: data?.summary || null };
}

export function fetchUsageStatus({ days = 7, status = '', search = '', page = 0, pageSize = PAGE_SIZE } = {}) {
  return call('admin_usage_status', { p_status: status || null }, { days, search, page, pageSize });
}

export function fetchActivityFeed({ days = 7, kind = '', search = '', page = 0, pageSize = PAGE_SIZE } = {}) {
  return call('admin_activity_feed', { p_kind: kind || null }, { days, search, page, pageSize });
}

// Todas as linhas do filtro, em páginas de 500, para o CSV.
export async function fetchAll(fetcher, params) {
  const out = [];
  for (let page = 0; page < 40; page++) {
    const { rows } = await fetcher({ ...params, page, pageSize: 500 });
    out.push(...rows);
    if (rows.length < 500) break;
  }
  return out;
}

export function formatDay(iso) {
  if (!iso) return '—';
  const [y, m, d] = String(iso).slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
}

// Dia do último acesso no fuso do Brasil (o banco devolve UTC).
export function formatSeen(ts) {
  if (!ts) return '—';
  return new Date(ts).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });
}

export function formatDuration(seconds) {
  if (!seconds) return '—';
  return `${Math.max(1, Math.round(seconds / 60))} min`;
}

export function activityDetail(row) {
  if (row.kind === 'treino') {
    return [row.label, `${row.sets_done || 0} série(s) feita(s)`].filter(Boolean).join(' · ');
  }
  const km = row.distance_m ? `${(row.distance_m / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 2 })} km` : '';
  return [RUN_KIND_LABELS[row.label], km].filter(Boolean).join(' · ') || '—';
}

export const STATUS_CSV = [
  { key: 'email', label: 'Email' },
  { key: 'name', label: 'Nome' },
  { key: 'status', label: 'Situacao' },
  { key: 'workouts', label: 'Treinos' },
  { key: 'runs', label: 'Corridas' },
  { key: 'walks', label: 'Caminhadas' },
  { key: 'rides', label: 'Pedais' },
  { key: 'last_activity', label: 'UltimaAtividade' },
  { key: 'last_seen', label: 'UltimoAcesso' },
  { key: 'created_at', label: 'CriadoEm' },
];

export const FEED_CSV = [
  { key: 'day', label: 'Data' },
  { key: 'kind', label: 'Tipo' },
  { key: 'email', label: 'Email' },
  { key: 'name', label: 'Nome' },
  { key: 'duration_s', label: 'DuracaoSegundos' },
  { key: 'distance_m', label: 'DistanciaMetros' },
  { key: 'sets_done', label: 'SeriesFeitas' },
];
