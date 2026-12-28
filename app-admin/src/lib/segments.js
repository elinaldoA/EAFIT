import { db } from './supabase';
import { fetchUsersPage } from './users';

export const MODULE_LABELS = {
  musculacao: 'Musculação', corrida: 'Run', caminhada: 'Walk',
  uso_musculacao: 'Já treinou', uso_corrida: 'Já correu', uso_caminhada: 'Já caminhou', uso_ciclismo: 'Já pedalou',
};

export const STATUS_LABELS = {
  active: 'Ativos', admin: 'Admins', banned: 'Banidos', unconfirmed: 'Não confirmados',
  inactive: 'Inativos (14+ dias sem treinar)', never_trained: 'Nunca treinaram',
  dormant: 'Sumidos (7+ dias sem treinar nem abrir o app)',
};

// Grupos prontos para Notificações → Enviar, sem precisar salvar um segmento.
// Mesmo formato de user_segments; o id com prefixo não colide com os uuids salvos.
export const READY_SEGMENTS = [
  { id: 'status:dormant', name: 'Sumidos: 7+ dias sem treinar nem abrir o app', filters: { status: 'dormant' } },
  { id: 'status:inactive', name: 'Inativos: 14+ dias sem treinar', filters: { status: 'inactive' } },
  { id: 'status:never_trained', name: 'Nunca treinaram', filters: { status: 'never_trained' } },
];

// Só guarda o que de fato filtra: filtro vazio não entra no segmento.
export function cleanFilters({ search, status, nivel, meta, country, state, city, module } = {}) {
  const out = {};
  if (search?.trim()) out.search = search.trim();
  if (status) out.status = status;
  if (nivel) out.nivel = nivel;
  if (meta) out.meta = meta;
  if (country) out.country = country;
  if (state) out.state = state;
  if (city) out.city = city;
  if (module) out.module = module;
  return out;
}

export function hasFilters(filters) {
  return Object.keys(cleanFilters(filters)).length > 0;
}

// Texto curto com os critérios, pra listar o segmento sem abrir.
export function describeFilters(filters) {
  const f = cleanFilters(filters);
  const parts = [];
  if (f.status) parts.push(STATUS_LABELS[f.status] || f.status);
  if (f.module) parts.push(`módulo ${MODULE_LABELS[f.module] || f.module}`);
  if (f.nivel) parts.push(`nível ${f.nivel}`);
  if (f.meta) parts.push(`objetivo ${f.meta}`);
  if (f.country) parts.push(f.country === '__none' ? 'sem país' : `país ${f.country}`);
  if (f.state) parts.push(`estado ${f.state}`);
  if (f.city) parts.push(`cidade ${f.city}`);
  if (f.search) parts.push(`busca "${f.search}"`);
  return parts.length ? parts.join(' · ') : 'todos os usuários';
}

export async function fetchSegments() {
  const { data, error } = await db.from('user_segments')
    .select('id, name, description, filters, created_at').order('created_at', { ascending: false });
  if (error) throw error;
  return data || [];
}

export async function createSegment({ name, description = '', filters, adminId }) {
  const { error } = await db.from('user_segments').insert({
    name: name.trim(), description: description.trim(), filters: cleanFilters(filters), created_by: adminId,
  });
  if (error) throw error;
}

export async function deleteSegment(id) {
  const { error } = await db.from('user_segments').delete().eq('id', id);
  if (error) throw error;
}

// Quantos usuários o segmento pega hoje (consulta de 1 linha, só o total).
export async function countSegment(segment) {
  const { total } = await fetchUsersPage({ ...cleanFilters(segment.filters), page: 0, pageSize: 1 });
  return Number(total);
}

// IDs dos usuários do segmento hoje (base inteira, mesmo teto da exportação).
export async function resolveSegment(segment) {
  const { rows } = await fetchUsersPage({ ...cleanFilters(segment.filters), page: 0, pageSize: 10000 });
  return rows.map(r => r.id);
}
