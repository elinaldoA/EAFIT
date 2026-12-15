import { db } from '../../lib/supabase';
import { t, decimal } from '../../lib/i18n';

// Caminhadas do EAFIT Walk (tabela public.walks): salvar, listar, apagar e as
// contas da semana. Esqueleto: o registro é manual; GPS e contador de passos
// ao vivo entram numa próxima etapa.

export const WALK_SAVED_EVENT = 'eafit:walk-saved';
export const WEEKLY_GOAL_MIN = 150; // meta semanal padrão (recomendação da OMS: 150 min)

const COLUMNS = 'id, client_id, walk_date, duration_s, distance_m, steps, notes, created_at';

export const formatKm = meters => decimal((Math.max(0, meters || 0) / 1000).toFixed(2));

export function formatDuration(totalSeconds) {
  const s = Math.max(0, Math.round(totalSeconds || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h ? `${h}h${String(m).padStart(2, '0')}` : `${m} min`;
}

// Segunda-feira (YYYY-MM-DD) da semana de uma data YYYY-MM-DD.
export function mondayOf(dateStr) {
  const d = new Date(`${dateStr}T12:00:00`);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
}

// Totais da semana de `today` e dos 7 dias (segunda → domingo, minutos por dia).
export function weekSummary(walks, today, goalMin = WEEKLY_GOAL_MIN) {
  const monday = mondayOf(today);
  const days = Array(7).fill(0);
  let seconds = 0, meters = 0, steps = 0, count = 0;
  for (const w of walks || []) {
    if (mondayOf(w.walk_date) !== monday) continue;
    const idx = (new Date(`${w.walk_date}T12:00:00`).getDay() + 6) % 7;
    days[idx] += Math.round(w.duration_s / 60);
    seconds += w.duration_s;
    meters += w.distance_m || 0;
    steps += w.steps || 0;
    count += 1;
  }
  const minutes = Math.round(seconds / 60);
  return { count, minutes, meters, steps, days, goalMin, pct: Math.min(100, Math.round((minutes / goalMin) * 100)) };
}

// Valida o formulário e monta a linha; devolve { error } quando algo não fecha.
export function manualWalk({ date, minutes, km = '', steps = '', notes = '' }, random = Math.random) {
  const min = Math.round(Number(String(minutes).replace(',', '.')));
  if (!date) return { error: t('Informe a data.') };
  if (!(min >= 1 && min <= 1440)) return { error: t('Informe a duração em minutos (1 a 1440).') };
  const kmNum = km === '' ? 0 : Number(String(km).replace(',', '.'));
  if (!(kmNum >= 0 && kmNum <= 200)) return { error: t('Distância inválida (0 a 200 km).') };
  const stepsNum = steps === '' ? null : Math.round(Number(steps));
  if (stepsNum !== null && !(stepsNum >= 0 && stepsNum <= 200000)) return { error: t('Passos inválidos.') };
  return {
    walk: {
      client_id: `w${Date.now().toString(36)}${random().toString(36).slice(2, 8)}`,
      walk_date: date,
      duration_s: min * 60,
      distance_m: Math.round(kmNum * 1000),
      steps: stepsNum,
      notes: notes.trim().slice(0, 500) || null,
    },
  };
}

export async function saveWalk(userId, walk) {
  const { data, error } = await db
    .from('walks')
    .upsert({ ...walk, user_id: userId }, { onConflict: 'user_id,client_id' })
    .select(COLUMNS)
    .single();
  if (error) throw error;
  window.dispatchEvent(new Event(WALK_SAVED_EVENT));
  return data;
}

export async function fetchWalks(userId, limit = 200) {
  const { data, error } = await db
    .from('walks')
    .select(COLUMNS)
    .eq('user_id', userId)
    .order('walk_date', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw error;
  return data || [];
}

export async function deleteWalk(userId, id) {
  const { error } = await db.from('walks').delete().eq('id', id).eq('user_id', userId);
  if (error) throw error;
  window.dispatchEvent(new Event(WALK_SAVED_EVENT));
}
