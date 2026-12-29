import { db } from './supabase';
import { fetchAllRows } from './paged';
import { softFail } from './softFail';

export const PAGE_SIZE = 50;

// A base inteira, usada pelo picklist de destinatários do Broadcast e pelo
// histórico de envios. O servidor corta cada resposta em 1000 linhas, então
// busca em páginas (a função já devolve na ordem de cadastro).
export async function fetchUsers() {
  return fetchAllRows(() => db.rpc('admin_list_users'));
}

// Ids das contas desativadas pelo admin. A lista paginada só traz
// banned_until, que também fica preenchido no banimento — é esta consulta que
// separa "desativado" de "banido". Falha aqui não derruba a lista.
export async function fetchDeactivatedIds() {
  try {
    const rows = await fetchAllRows(() => db.from('account_deactivations').select('user_id').order('user_id'));
    return new Set(rows.map(r => r.user_id));
  } catch (err) {
    return softFail('Usuários: contas desativadas', new Set())(err);
  }
}

// Provedores de login (google, email...) das contas da página: id -> lista.
// Falha aqui não derruba a lista; a coluna só fica sem a informação.
export async function fetchProviders(ids) {
  try {
    if (!ids.length) return new Map();
    const { data, error } = await db.rpc('admin_user_providers', { p_ids: ids });
    if (error) throw error;
    return new Map((data || []).map(r => [r.up_id, r.up_providers || []]));
  } catch (err) {
    return softFail('Usuários: forma de login', new Map())(err);
  }
}

// País (ISO-2) das contas da página: id -> 'BR'. Falha não derruba a lista.
export async function fetchCountries(ids) {
  try {
    if (!ids.length) return new Map();
    const { data, error } = await db.rpc('admin_user_countries', { p_ids: ids });
    if (error) throw error;
    return new Map((data || []).map(r => [r.uco_id, r.uco_country]));
  } catch (err) {
    return softFail('Usuários: país', new Map())(err);
  }
}

// Contas por país na base inteira: [{ country: 'BR'|null, users }].
export async function fetchCountrySummary() {
  try {
    const { data, error } = await db.rpc('admin_users_by_country');
    if (error) throw error;
    return (data || []).map(r => ({ country: r.ubc_country, users: Number(r.ubc_users) }));
  } catch (err) {
    return softFail('Usuários: contas por país', [])(err);
  }
}

// Contas por país/estado/cidade: [{ country, state, city, users }].
export async function fetchPlaceSummary() {
  try {
    const rows = await fetchAllRows(() => db.rpc('admin_users_by_place').order('ubp_country').order('ubp_state').order('ubp_city'));
    return rows.map(r => ({ country: r.ubp_country, state: r.ubp_state, city: r.ubp_city, users: Number(r.ubp_users) }));
  } catch (err) {
    return softFail('Usuários: contas por cidade', [])(err);
  }
}

// Opções de um filtro de local: soma as contas por `key` ('state' ou 'city'),
// só dentro do país/estado já escolhidos.
export function placeOptions(rows, key, { country = '', state = '' } = {}) {
  const totals = new Map();
  for (const r of rows) {
    if (!r[key] || (country && r.country !== country) || (state && r.state !== state)) continue;
    totals.set(r[key], (totals.get(r[key]) || 0) + r.users);
  }
  return [...totals].map(([value, users]) => ({ value, users }))
    .sort((a, b) => a.value.localeCompare(b.value, 'pt-BR'));
}

export async function fetchUsersPage({ search = '', status = '', sort = '', nivel = '', meta = '', country = '', state = '', city = '', module = '', page = 0, pageSize = PAGE_SIZE } = {}) {
  const { data, error } = await db.rpc('admin_list_users_page', {
    search: search || null,
    status_filter: status || null,
    page_size: pageSize,
    page_offset: page * pageSize,
    sort_by: sort || 'created_desc',
    nivel_filter: nivel || null,
    meta_filter: meta || null,
    ...(country ? { country_filter: country } : {}),
    ...(state ? { state_filter: state } : {}),
    ...(city ? { city_filter: city } : {}),
    ...(module ? { module_filter: module } : {}),
  });
  if (error) throw error;
  const rows = data || [];
  return { rows, total: rows[0]?.total_count ?? 0 };
}
