import { todayDate, DAY_NAMES } from '../data/treinoData';
import { pausedDaySet, addDays } from './pause';

import { locale } from './i18n';
// Parses a "YYYY-MM-DD" string as a local date at noon, avoiding the UTC
// midnight parsing of `new Date(str)` shifting the day in negative-offset timezones.
export function parseLocalDate(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y, m - 1, d, 12);
}

export function toDateStr(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function fmtDate(dateStr) {
  const d = new Date(dateStr + 'T12:00:00');
  return d.toLocaleDateString(locale, { day: '2-digit', month: '2-digit' });
}

// Dias restantes até endDate (negativo = já vencido). Compara datas puras
// (meio-dia local), não timestamps, pra não variar com hora do dia.
export function daysUntil(endDate) {
  const diffMs = parseLocalDate(endDate) - parseLocalDate(todayDate());
  return Math.round(diffMs / 86400000);
}

// Returns the "YYYY-MM-DD" date of `dayName` within the calendar week (Sun-Sat) containing today.
// `at` muda a semana de referência (fila offline: a semana em que a pessoa marcou).
export function getDateForWeekday(dayName, at) {
  const idx = DAY_NAMES.indexOf(dayName);
  const today = parseLocalDate(todayDate(at));
  const d = new Date(today);
  // Semana de segunda a domingo (como getWeekStart): no domingo, "Segunda" é a
  // de seis dias atrás, não a de amanhã.
  d.setDate(today.getDate() + ((idx + 6) % 7 - (today.getDay() + 6) % 7));
  return toDateStr(d);
}

export function getWeekStart(weeksAgo = 0) {
  const now = new Date();
  const day = now.getDay();
  const diff = now.getDate() - day + (day === 0 ? -6 : 1) - weeksAgo * 7;
  return toDateStr(new Date(now.getFullYear(), now.getMonth(), diff));
}

// Nome exibido para o usuário: apelido, senão nome, senão o e-mail.
export function getDisplayName(user) {
  const md = user?.user_metadata || {};
  return md.apelido?.trim() || md.nome?.trim() || user?.email || '';
}

// Só o primeiro nome (ou a parte do e-mail antes do @), para a saudação do topo.
export function greetingName(user) {
  const full = getDisplayName(user);
  if (!full) return '';
  if (full.includes('@')) return full.split('@')[0];
  return full.trim().split(/\s+/)[0];
}

// 'morning' | 'afternoon' | 'night' pela hora local.
export function dayPeriod(date = new Date()) {
  const h = date.getHours();
  return h < 12 ? 'morning' : h < 18 ? 'afternoon' : 'night';
}

export function formatDuration(ms) {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function parseRestSeconds(descanso) {
  if (!descanso) return 0;
  const min = descanso.match(/(\d+)\s*min/);
  if (min) return parseInt(min[1], 10) * 60;
  const sec = descanso.match(/(\d+)\s*s/);
  if (sec) return parseInt(sec[1], 10);
  return 0;
}

// parseFloat trunca em vírgula ("12,5" -> 12) — aceita decimal em formato pt-BR.
export function parseDecimal(str) {
  if (typeof str !== 'string') return parseFloat(str);
  return parseFloat(str.replace(',', '.'));
}

// Extrai o teto numérico de uma faixa de reps ("8-10" -> 10, "12" -> 12).
// Retorna null pra texto sem faixa numérica clara ("até a falha", "45s", cardio).
export function parseRepCeiling(repsStr) {
  const range = repsStr.match(/(\d+)\s*-\s*(\d+)/);
  if (range) return parseInt(range[2], 10);
  const single = repsStr.match(/^(\d+)$/);
  return single ? parseInt(single[1], 10) : null;
}

// Sequência de dias seguidos treinando, contando de hoje pra trás. Os dias
// cobertos por `pauses` (modo pausa, ver lib/pause.js) não quebram a sequência
// nem somam a ela: o tempo parado congela. `today` existe pra teste.
export function calcStreak(dates, pauses = [], today = todayDate()) {
  if (!dates.length) return 0;
  const paused = pausedDaySet(pauses);
  const unique = [...new Set(dates)].sort().reverse();
  let streak = 0;
  let prev = parseLocalDate(today);
  for (const d of unique) {
    const curr = parseLocalDate(d);
    const diff = Math.round((prev - curr) / 86400000);
    let bridged = diff <= 1;
    if (!bridged) {
      // todos os dias entre este treino e o anterior precisam estar em pausa
      bridged = true;
      for (let i = 1; i < diff; i++) {
        if (!paused.has(addDays(d, i))) { bridged = false; break; }
      }
    }
    if (bridged) { streak++; prev = curr; }
    else break;
  }
  return streak;
}
