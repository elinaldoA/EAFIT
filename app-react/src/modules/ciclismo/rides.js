import { db } from '../../lib/supabase';
import { t, decimal } from '../../lib/i18n';
import { cleanRoute, applyZones } from '../corrida/route';
import { buildGpx, downloadText } from '../corrida/gpx';
import { mondayOf, addDays, weekdayIndex } from '../caminhada/walks';

// Pedais do EAFIT Bike (tabela public.rides): salvar, listar, apagar e as contas
// de meta, períodos, recordes e calorias. O pedal vem da gravação ao vivo (liveRide.js).

export const RIDE_SAVED_EVENT = 'eafit:ride-saved';
export const DEFAULT_KM_GOAL = 80;
export const KM_GOAL_KEY = 'eafit_bike_km_goal';
export const RIDE_TYPE_KEY = 'eafit_bike_type';
export const RIDE_AUTOPAUSE_KEY = 'eafit_bike_autopause';
export const RIDE_VOICE_KEY = 'eafit_bike_voice';
export const MONTH_KM_GOAL = 100;
export const MONTH_ELEV_GOAL = 3000;
// Pedal curto demais não entra no recorde de média (uma descida de 300 m ganharia).
export const RECORD_MIN_M = 5000;
// Média máxima aceita pelo banco, em m/s (79 km/h).
export const MAX_AVG_MS = 22;

export const RIDE_TYPES = Object.freeze(['estrada', 'urbano', 'trilha']);
export const rideTypeLabel = type => ({ estrada: t('Estrada'), urbano: t('Urbano'), trilha: t('Trilha') })[type] || t('Estrada');

const COLUMNS = 'id, client_id, ride_date, started_at, duration_s, distance_m, max_speed_kmh, elev_gain_m, ride_type, title, visibility, route, elev_profile';

// ---- formatação ------------------------------------------------------------

export const formatKm1 = meters => decimal((Math.max(0, meters || 0) / 1000).toFixed(1));
export const formatSpeed = kmh => decimal((Math.max(0, kmh || 0)).toFixed(1));
export const avgSpeed = (meters, seconds) => (seconds > 0 ? (meters / seconds) * 3.6 : 0);

export function defaultTitle(date) {
  const h = date.getHours();
  if (h < 12) return t('Pedal da manhã');
  return h < 18 ? t('Pedal da tarde') : t('Pedal da noite');
}

// ---- meta da semana (guardada no aparelho) ----------------------------------

export function readKmGoal() {
  try {
    const n = Number(localStorage.getItem(KM_GOAL_KEY));
    return n >= 5 && n <= 1000 ? Math.round(n) : DEFAULT_KM_GOAL;
  } catch { return DEFAULT_KM_GOAL; }
}

export function writeKmGoal(n) {
  const goal = Math.round(Number(n));
  if (!(goal >= 5 && goal <= 1000)) return false;
  try { localStorage.setItem(KM_GOAL_KEY, String(goal)); } catch { /* sem storage */ }
  return true;
}

// ---- contas -----------------------------------------------------------------

export function totals(rides) {
  let meters = 0, seconds = 0, gain = 0;
  for (const r of rides || []) {
    meters += r.distance_m || 0;
    seconds += r.duration_s || 0;
    gain += r.elev_gain_m || 0;
  }
  return { count: (rides || []).length, meters, seconds, gain };
}

// Pedais do período que contém `today`: 'semana' (segunda a domingo), 'mes' ou 'ano'.
export function inPeriod(rides, period, today) {
  const list = rides || [];
  if (period === 'semana') {
    const monday = mondayOf(today);
    const sunday = addDays(monday, 6);
    return list.filter(r => r.ride_date >= monday && r.ride_date <= sunday);
  }
  const prefix = today.slice(0, period === 'ano' ? 4 : 7);
  return list.filter(r => r.ride_date.startsWith(prefix));
}

// Semana de `today`: totais, metros por dia (segunda → domingo) e % da meta em km.
export function weekSummary(rides, today, goalKm = DEFAULT_KM_GOAL) {
  const week = inPeriod(rides, 'semana', today);
  const days = Array(7).fill(0);
  for (const r of week) days[weekdayIndex(r.ride_date)] += r.distance_m || 0;
  const sum = totals(week);
  return { ...sum, days, goalKm, pct: Math.min(100, Math.round((sum.meters / (goalKm * 1000)) * 100)) };
}

// Recordes: maior distância, melhor média (pedais de 5 km ou mais) e maior subida; 0 = sem recorde.
export function records(rides) {
  const out = { meters: 0, avgKmh: 0, gain: 0 };
  for (const r of rides || []) {
    out.meters = Math.max(out.meters, r.distance_m || 0);
    out.gain = Math.max(out.gain, r.elev_gain_m || 0);
    if ((r.distance_m || 0) >= RECORD_MIN_M) out.avgKmh = Math.max(out.avgKmh, avgSpeed(r.distance_m, r.duration_s));
  }
  return out;
}

// Estimativa de calorias: MET pela velocidade média × peso (kg) × horas. null sem peso.
export function estimateKcal(meters, seconds, weightKg) {
  const kg = Number(String(weightKg ?? '').replace(',', '.'));
  if (!(kg >= 30 && kg <= 300) || !(seconds > 0) || !(meters > 0)) return null;
  const v = avgSpeed(meters, seconds);
  const met = v < 16 ? 4 : v < 19 ? 6.8 : v < 22 ? 8 : v < 26 ? 10 : 12;
  return Math.round(met * kg * (seconds / 3600));
}

// ---- servidor ---------------------------------------------------------------

const cleanRow = r => ({ ...r, max_speed_kmh: r.max_speed_kmh == null ? null : Number(r.max_speed_kmh), route: cleanRoute(r.route) });

export async function saveRide(userId, ride) {
  const { data, error } = await db
    .from('rides')
    .upsert({ ...ride, user_id: userId }, { onConflict: 'user_id,client_id' })
    .select(COLUMNS)
    .single();
  if (error) throw error;
  window.dispatchEvent(new Event(RIDE_SAVED_EVENT));
  return cleanRow(data);
}

export async function fetchRides(userId, limit = 400) {
  const { data, error } = await db
    .from('rides')
    .select(COLUMNS)
    .eq('user_id', userId)
    .order('started_at', { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data || []).map(cleanRow);
}

// O que dá para mudar num pedal salvo: nome, tipo e quem vê. Distância, tempo e
// percurso vieram do GPS e não mudam.
export function ridePatch(ride, { title, type, visibility }) {
  return {
    title: String(title || '').trim().slice(0, 80) || defaultTitle(new Date(ride.started_at)),
    ride_type: RIDE_TYPES.includes(type) ? type : ride.ride_type,
    visibility: visibility === 'privado' ? 'privado' : 'amigos',
  };
}

export async function updateRide(userId, id, patch) {
  const { error } = await db.from('rides').update(patch).eq('id', id).eq('user_id', userId);
  if (error) throw error;
  window.dispatchEvent(new Event(RIDE_SAVED_EVENT));
}

// ---- exportar -----------------------------------------------------------------

export const rideGpx = ride => buildGpx(
  { ...ride, title: ride.title || defaultTitle(new Date(ride.started_at)) },
  { creator: 'EAFIT Bike', sport: 'cycling' },
);
export const rideGpxFilename = ride => `eafit-bike-${ride.ride_date}.gpx`;
export const downloadRideGpx = ride => downloadText(rideGpxFilename(ride), rideGpx(ride), 'application/gpx+xml');

export async function deleteRide(userId, id) {
  const { error } = await db.from('rides').delete().eq('id', id).eq('user_id', userId);
  if (error) throw error;
  window.dispatchEvent(new Event(RIDE_SAVED_EVENT));
}

// Zona de privacidade nova: tira a zona também dos pedais já salvos. Devolve quantos mudaram.
export async function applyZonesToRides(userId, zones) {
  const { data, error } = await db.from('rides').select('id, route').eq('user_id', userId);
  if (error) throw error;
  let changed = 0;
  for (const row of data || []) {
    const before = cleanRoute(row.route);
    if (!before.length) continue;
    const after = applyZones(before, zones);
    if (JSON.stringify(after) === JSON.stringify(before)) continue;
    const { error: upErr } = await db.from('rides').update({ route: after }).eq('id', row.id).eq('user_id', userId);
    if (upErr) throw upErr;
    changed++;
  }
  return changed;
}

// Ranking de km da semana entre mim e os amigos que compartilham atividade
// (função ride_friends_week). Empate divide a posição.
export async function fetchRideFriendsWeek() {
  const { data, error } = await db.rpc('ride_friends_week');
  if (error) throw error;
  let rank = 0;
  let last = null;
  return (data || []).map((r, i) => {
    const meters = Number(r.rw_meters) || 0;
    if (meters !== last) { rank = i + 1; last = meters; }
    return { name: r.rw_name, isMe: !!r.rw_is_me, meters, rank };
  });
}
