import { db } from './supabase';
import { trackFeature } from './tracking';
import { addDays } from './pause';
import { normalizeTime } from './supplements';
import { t } from './i18n';

// Respiração e relaxamento: sessões guiadas em ciclos de inspirar, segurar,
// expirar e segurar. O app só conduz o ritmo; não trata nenhuma condição de saúde.
export const MIN_SAVE_SECONDS = 20;
export const DURATIONS_MIN = [1, 3, 5, 10];
const PREFS_KEY = 'breath_prefs';

// pattern: segundos de [inspirar, segurar, expirar, segurar]. Fase com 0 é pulada.
export const TECHNIQUES = [
  { key: '478', emoji: '🌙', pattern: [4, 7, 8, 0], name: t('4-7-8 para dormir'), desc: t('Expiração longa para desacelerar antes de deitar.') },
  { key: 'box', emoji: '🔲', pattern: [4, 4, 4, 4], name: t('Respiração quadrada'), desc: t('Quatro tempos iguais: foco e calma antes de algo importante.') },
  { key: 'coerente', emoji: '🌊', pattern: [5, 0, 5, 0], name: t('Respiração equilibrada'), desc: t('Ritmo suave de 5 segundos para acalmar o estresse do dia.') },
  { key: 'relax', emoji: '💪', pattern: [4, 0, 6, 0], name: t('Relaxar depois do treino'), desc: t('Expirar mais do que inspirar ajuda a baixar o ritmo do corpo.') },
];

export const PHASE_LABELS = [t('Inspire'), t('Segure'), t('Expire'), t('Segure')];

export const techniqueByKey = key => TECHNIQUES.find(x => x.key === key) || null;
export const cycleSeconds = pattern => pattern.reduce((a, b) => a + b, 0);

// Duração real da sessão: arredonda para ciclos inteiros, para terminar ao fim de uma expiração.
export function sessionSeconds(pattern, minutes) {
  const cycle = cycleSeconds(pattern);
  if (cycle <= 0) return 0;
  return Math.max(1, Math.round((minutes * 60) / cycle)) * cycle;
}

// Em que fase a sessão está após `elapsedMs` de respiração (sem contar pausas).
// Devolve { phase (0 a 3), left (segundos até a próxima fase), length (da fase), cycle (0, 1, ...) }.
export function phaseAt(pattern, elapsedMs) {
  const cycle = cycleSeconds(pattern);
  if (cycle <= 0) return null;
  const sec = Math.max(0, elapsedMs) / 1000;
  const inCycle = sec % cycle;
  let acc = 0;
  for (let i = 0; i < pattern.length; i++) {
    if (!pattern[i]) continue;
    if (inCycle < acc + pattern[i]) return { phase: i, left: Math.ceil(acc + pattern[i] - inCycle), length: pattern[i], cycle: Math.floor(sec / cycle) };
    acc += pattern[i];
  }
  return { phase: 0, left: pattern[0] || 1, length: pattern[0] || 1, cycle: Math.floor(sec / cycle) };
}

// Tamanho do círculo animado: cheio ao inspirar e segurar o ar, pequeno ao expirar.
export const orbScale = phase => (phase === 0 || phase === 1 ? 1 : 0.55);

export const DEFAULT_REMIND_AT = '21:30';
const DAY_KEY = 'breath_last_day';

// technique/minutes/cues: a sessão. voice: narra "inspire/segure/expire" (desligado
// por padrão). remind/remindAt: lembrete diário no horário escolhido.
export function readPrefs() {
  const def = { technique: '478', minutes: 3, cues: true, voice: false, remind: false, remindAt: DEFAULT_REMIND_AT };
  try {
    const v = JSON.parse(localStorage.getItem(PREFS_KEY) || '{}');
    return {
      technique: techniqueByKey(v.technique) ? v.technique : def.technique,
      minutes: DURATIONS_MIN.includes(v.minutes) ? v.minutes : def.minutes,
      cues: v.cues !== false,
      voice: v.voice === true,
      remind: v.remind === true,
      remindAt: normalizeTime(v.remindAt) || def.remindAt,
    };
  } catch {
    return def;
  }
}

// Horário do lembrete de respiração: o da conta (user_metadata.breathAt, que o servidor
// também usa para o push) ou, sem ele, o deste aparelho.
export function breathAtOf(meta) {
  return normalizeTime(meta?.breathAt) || readPrefs().remindAt;
}

export function savePrefs(prefs) {
  try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch { /* sem storage: só não lembra */ }
  try { window.dispatchEvent(new Event('breathing-changed')); } catch { /* sem window */ }
}

// Quem já respirou hoje não precisa do lembrete do dia.
export function markPracticedToday(date) {
  try { localStorage.setItem(DAY_KEY, date); } catch { /* sem storage */ }
}

export function practicedOn(date) {
  try { return localStorage.getItem(DAY_KEY) === date; } catch { return false; }
}

export async function fetchBreathing(userId, sinceDate) {
  const { data, error } = await db
    .from('breathing_sessions')
    .select('session_date, technique, seconds')
    .eq('user_id', userId)
    .gte('session_date', sinceDate)
    .order('session_date', { ascending: false })
    .limit(500);
  if (error) throw error;
  return data || [];
}

export async function saveBreathing(userId, date, technique, seconds) {
  trackFeature('breathing');
  const secs = Math.round(seconds);
  if (secs < MIN_SAVE_SECONDS) return false;
  const { error } = await db.from('breathing_sessions').insert({ user_id: userId, session_date: date, technique, seconds: Math.min(secs, 3600) });
  if (error) throw error;
  return true;
}

// Sessões, minutos e dias em que a pessoa respirou, nos últimos `days` dias (hoje incluso).
export function summarizeBreathing(rows, today, days = 7) {
  const since = addDays(today, -(days - 1));
  const list = (rows || []).filter(r => r.session_date >= since && r.session_date <= today);
  return {
    sessions: list.length,
    minutes: Math.round(list.reduce((a, r) => a + Number(r.seconds || 0), 0) / 60),
    days: new Set(list.map(r => r.session_date)).size,
  };
}
