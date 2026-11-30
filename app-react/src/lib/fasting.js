import { db } from './supabase';
import { trackFeature } from './tracking';
import { t } from './i18n';

// Jejum intermitente: um cronômetro com meta em horas. O app só mede o tempo e
// lembra quando a meta chega; não prescreve jejum nem diz o que é seguro para
// cada pessoa. Dado privado do usuário (RLS), um jejum em andamento por vez.
export const MIN_TARGET_H = 8;
export const MAX_TARGET_H = 48;
export const MAX_BACKDATE_H = 72;
const HOUR = 3600000;
const CACHE_KEY = 'fasting_cache';
const PROTOCOL_KEY = 'fasting_protocol';

// "16:8" = 16 h de jejum e 8 h de janela para comer.
export const PROTOCOLS = [12, 14, 16, 18, 20, 24].map(h => ({ hours: h, label: h === 24 ? '24 h' : `${h}:${24 - h}` }));

export const isValidTarget = h => Number.isInteger(h) && h >= MIN_TARGET_H && h <= MAX_TARGET_H;

export function readProtocol() {
  try {
    const v = Number(localStorage.getItem(PROTOCOL_KEY));
    return isValidTarget(v) ? v : 16;
  } catch {
    return 16;
  }
}

export function saveProtocol(h) {
  try { localStorage.setItem(PROTOCOL_KEY, String(h)); } catch { /* sem storage: só não lembra */ }
}

const COLUMNS = 'id, started_at, ended_at, target_hours';
const rowToFast = r => ({
  id: r.id,
  start: new Date(r.started_at).getTime(),
  end: r.ended_at ? new Date(r.ended_at).getTime() : null,
  target: Number(r.target_hours),
});

export async function fetchFasts(userId, sinceMs = 0) {
  const { data, error } = await db
    .from('fasting_logs')
    .select(COLUMNS)
    .eq('user_id', userId)
    .gte('started_at', new Date(sinceMs).toISOString())
    .order('started_at', { ascending: false })
    .limit(500);
  if (error) throw error;
  return (data || []).map(rowToFast);
}

export async function startFast(userId, targetHours, startMs = Date.now()) {
  trackFeature('fasting');
  const { data, error } = await db
    .from('fasting_logs')
    .insert({ user_id: userId, started_at: new Date(startMs).toISOString(), target_hours: targetHours })
    .select(COLUMNS)
    .single();
  if (error) throw error;
  return rowToFast(data);
}

export async function endFast(userId, id, endMs = Date.now()) {
  const { error } = await db.from('fasting_logs').update({ ended_at: new Date(endMs).toISOString() }).eq('id', id).eq('user_id', userId);
  if (error) throw error;
}

export async function updateFast(userId, id, patch) {
  const row = {};
  if (patch.start != null) row.started_at = new Date(patch.start).toISOString();
  if (patch.target != null) row.target_hours = patch.target;
  const { error } = await db.from('fasting_logs').update(row).eq('id', id).eq('user_id', userId);
  if (error) throw error;
}

export async function deleteFast(userId, id) {
  const { error } = await db.from('fasting_logs').delete().eq('id', id).eq('user_id', userId);
  if (error) throw error;
}

// Início digitado/ajustado: não pode estar no futuro nem muito no passado.
export function validateStart(startMs, now = Date.now()) {
  if (!Number.isFinite(startMs)) return { ok: false, error: t('Informe data e hora válidas') };
  if (startMs > now + 60000) return { ok: false, error: t('O início não pode estar no futuro') };
  if (now - startMs > MAX_BACKDATE_H * HOUR) return { ok: false, error: t('O início não pode ser de mais de {h} horas atrás', { h: MAX_BACKDATE_H }) };
  return { ok: true };
}

// Andamento de um jejum: horas decorridas, % da meta, quanto falta e quando termina.
export function progress(fast, now = Date.now()) {
  const end = fast.end ?? now;
  const elapsedMs = Math.max(0, end - fast.start);
  const targetMs = fast.target * HOUR;
  return {
    elapsedMs,
    pct: Math.min(100, Math.round((elapsedMs / targetMs) * 100)),
    remainingMs: Math.max(0, targetMs - elapsedMs),
    reached: elapsedMs >= targetMs,
    goalAt: fast.start + targetMs,
  };
}

// 5400000 → "1h30"; 3600000 → "1h"; 1800000 → "30min".
export function fmtHM(ms) {
  const total = Math.max(0, Math.floor(ms / 60000));
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (!h) return `${m}min`;
  return m ? `${h}h${String(m).padStart(2, '0')}` : `${h}h`;
}

// Frase neutra sobre o momento do jejum. Sem promessa de efeito no corpo.
export function phaseText(elapsedMs, reached) {
  const h = elapsedMs / HOUR;
  if (reached) return t('Meta batida! Quando terminar, volte a comer com calma e beba água.');
  if (h < 4) return t('Começo do jejum: a última refeição ainda está sendo digerida. Beba água.');
  if (h < 12) return t('Jejum em andamento. Água, café ou chá sem açúcar não quebram o jejum para a maioria das pessoas.');
  return t('Jejum longo: fique atento à hidratação e pare se sentir tontura ou mal-estar.');
}

// Resumo dos jejuns terminados nos últimos `days` dias.
export function summarizeFasts(fasts, now = Date.now(), days = 30) {
  const since = now - days * 24 * HOUR;
  const done = (fasts || []).filter(f => f.end && f.end >= since);
  if (!done.length) return { count: 0, reached: 0, avgMs: null, longestMs: null, rate: null };
  const durs = done.map(f => f.end - f.start);
  const reached = done.filter(f => f.end - f.start >= f.target * HOUR).length;
  return {
    count: done.length,
    reached,
    avgMs: Math.round(durs.reduce((a, b) => a + b, 0) / durs.length),
    longestMs: Math.max(...durs),
    rate: Math.round((reached / done.length) * 100),
  };
}

// Cópia local do jejum em andamento para o aviso de "meta batida" funcionar sem rede.
export function cacheActiveFast(fast) {
  try {
    if (fast && !fast.end) localStorage.setItem(CACHE_KEY, JSON.stringify({ id: fast.id, goalAt: fast.start + fast.target * HOUR, target: fast.target }));
    else localStorage.removeItem(CACHE_KEY);
  } catch { /* sem storage: o aviso só espera a próxima abertura */ }
  try { window.dispatchEvent(new Event('fasting-changed')); } catch { /* sem window */ }
}

export function readCachedFast() {
  try {
    const v = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null');
    return v && v.id && Number.isFinite(v.goalAt) ? v : null;
  } catch {
    return null;
  }
}

// <input type="datetime-local"> ↔ milissegundos (hora local).
export function toLocalInput(ms) {
  const d = new Date(ms);
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function fromLocalInput(value) {
  const ms = new Date(value).getTime();
  return Number.isFinite(ms) ? ms : NaN;
}
