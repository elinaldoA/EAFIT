import { addDays } from './pause';
import { parseLocalDate } from './utils';

// Prontidão pelo check-in: energia e sono baixos por vários dias seguidos pedem
// uma semana leve, mesmo que o plano ainda não tenha chegado nela. A leitura é
// pura (os check-ins vêm de lib/checkin.js); a escolha de aplicar fica com a
// pessoa e vale só até o fim da semana (domingo a sábado, como o resto do app).
export const READINESS_WINDOW_DAYS = 5;
export const READINESS_MIN_CHECKINS = 3;
export const READINESS_LOW_AVG = 2.5;

const OVERRIDE_KEY = 'readiness_deload';
const weekStart = today => addDays(today, -parseLocalDate(today).getDay());

const avg = values => values.reduce((a, b) => a + b, 0) / values.length;

// checkins: [{ checkin_date, energy, sleep }]. Devolve { low, avg, days } onde
// avg é a média de energia e sono (1 a 5) dos últimos dias com resposta.
export function readinessFromCheckins(checkins, today) {
  const since = addDays(today, -(READINESS_WINDOW_DAYS - 1));
  const recent = (checkins || []).filter(c => c.checkin_date >= since && c.checkin_date <= today
    && Number.isFinite(Number(c.energy)) && Number.isFinite(Number(c.sleep)));
  if (recent.length < READINESS_MIN_CHECKINS) return { low: false, avg: null, days: recent.length };
  const mean = avg(recent.map(c => (Number(c.energy) + Number(c.sleep)) / 2));
  return { low: mean <= READINESS_LOW_AVG, avg: Math.round(mean * 10) / 10, days: recent.length };
}

// A semana leve escolhida pelo check-in vale para a semana em que foi pedida.
export function readDeloadOverride(today) {
  try {
    return localStorage.getItem(OVERRIDE_KEY) === weekStart(today);
  } catch {
    return false;
  }
}

export function setDeloadOverride(on, today) {
  try {
    if (on) localStorage.setItem(OVERRIDE_KEY, weekStart(today));
    else localStorage.removeItem(OVERRIDE_KEY);
  } catch { /* sem storage: a escolha só não persiste */ }
}
