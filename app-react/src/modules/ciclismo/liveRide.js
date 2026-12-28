import { useSyncExternalStore } from 'react';
import { startRun, pauseRun, resumeRun, addRoutePoint, addElevation, elapsedMs, isPaused, autoPauseRun, autoResumeRun } from '../corrida/liveRun';
import { privateRoute } from '../corrida/route';
import { elevationGain } from '../corrida/elevation';
import { toDay } from '../caminhada/walks';
import { USER_DATA_EVENT } from '../../lib/userDataEvent';
import { RIDE_TYPES, defaultTitle } from './rides';

// Pedal ao vivo do EAFIT Bike. Usa as contas puras da corrida (cronômetro com
// pausa, percurso, altimetria) e uma loja própria no aparelho, para sobreviver a
// recarregar a página. Além disso guarda as últimas leituras de distância (para a
// velocidade atual e a máxima) e o perfil de altitude, um ponto a cada ~100 m.

export { elapsedMs, isPaused, pauseRun, resumeRun, addRoutePoint, autoPauseRun, autoResumeRun };

// Teto do filtro de GPS no pedal: 25 m/s (90 km/h), acima disso é salto de sinal.
export const RIDE_MAX_SPEED_MS = 25;
// Janela (ms de pedal) das leituras usadas na velocidade atual.
const WINDOW_MS = 12000;
// Sem leitura nova por tanto tempo, está parado.
const STOPPED_MS = 6000;
// A máxima só vale com pelo menos este trecho medido (um ponto torto do GPS não vira recorde).
const MAX_SPAN_MS = 5000;
export const PROFILE_STEP_M = 100;
export const MAX_PROFILE_POINTS = 1200;

export const startRide = ({ type = 'estrada' } = {}, now = Date.now()) => ({
  ...startRun({ gps: true }, now),
  kind: 'ride',
  type: RIDE_TYPES.includes(type) ? type : 'estrada',
  recent: [],
  maxKmh: 0,
  profile: [],
});

// km/h entre a primeira e a última leitura da janela; 0 com trecho curto demais.
function windowKmh(recent, minSpan) {
  const last = recent.at(-1);
  if (!last) return 0;
  const first = recent[0];
  const span = last[0] - first[0];
  return span >= minSpan ? ((last[1] - first[1]) / span) * 3600 : 0;
}

export function currentSpeedKmh(s, now = Date.now()) {
  if (!s || isPaused(s)) return 0;
  const last = s.recent?.at(-1);
  if (!last || elapsedMs(s, now) - last[0] > STOPPED_MS) return 0;
  return Math.min(RIDE_MAX_SPEED_MS * 3.6, windowKmh(s.recent, 2000));
}

// Nova distância total (metros). `at`: hora do fix. Distância menor é ignorada.
export function setRideDistance(s, meters, at = Date.now()) {
  if (!s || !(meters > s.meters)) return s;
  const prev = s.recent?.at(-1);
  const el = Math.max(elapsedMs(s, at), prev?.[0] || 0);
  // Depois de um buraco (sinal perdido) não se sabe em quanto tempo a distância foi
  // feita: a janela recomeça nesta leitura, sem o trecho que faltou.
  const base = !prev ? [[Math.max(0, el - 1000), s.meters]] : el - prev[0] <= WINDOW_MS ? s.recent : [];
  const recent = [...base, [el, meters]].filter(p => el - p[0] <= WINDOW_MS);
  const maxKmh = Math.max(s.maxKmh || 0, Math.min(RIDE_MAX_SPEED_MS * 3.6, windowKmh(recent, MAX_SPAN_MS)));
  return { ...s, meters, recent, maxKmh, updatedAt: Math.max(s.updatedAt || 0, at) };
}

// Altitude do GPS: soma a subida e, a cada PROFILE_STEP_M, guarda um ponto do perfil.
export function addRideAltitude(s, altitude, altitudeAccuracy) {
  const next = addElevation(s, altitude, altitudeAccuracy);
  if (next === s || next.elev?.smooth == null) return next;
  const profile = next.profile || [];
  const last = profile.at(-1);
  if (last && next.meters - last[0] < PROFILE_STEP_M) return next;
  let list = [...profile, [Math.round(next.meters), Math.round(next.elev.smooth)]];
  if (list.length > MAX_PROFILE_POINTS) list = list.filter((_, i) => i % 2 === 0 || i === list.length - 1);
  return { ...next, profile: list };
}

// Linha para salvar (rides.js). O percurso sai sem os 200 m das pontas e sem as zonas.
export function finishRide(s, { now = Date.now(), title = '', visibility = 'amigos', zones = [] } = {}) {
  const date = new Date(s.startedAt);
  return {
    client_id: s.id,
    ride_date: toDay(date),
    started_at: date.toISOString(),
    duration_s: Math.max(1, Math.min(172800, Math.round(elapsedMs(s, now) / 1000))),
    distance_m: Math.max(0, Math.min(1000000, Math.round(s.meters))),
    max_speed_kmh: s.maxKmh > 0 ? Math.round(s.maxKmh * 10) / 10 : null,
    elev_gain_m: elevationGain(s.elev),
    ride_type: s.type,
    title: String(title || '').trim().slice(0, 80) || defaultTitle(date),
    route: privateRoute(s.route, zones),
    elev_profile: s.profile || [],
    visibility: visibility === 'privado' ? 'privado' : 'amigos',
  };
}

// ---- loja -------------------------------------------------------------------

const KEY = 'eafit_live_ride';
export const STALE_MS = 48 * 60 * 60 * 1000;
// Gravar o percurso inteiro a cada leitura pesa: entre uma pausa e outra, grava no máximo a cada 2 s.
const PERSIST_EVERY_MS = 2000;

const listeners = new Set();
let cache;
let timer = null;
let lastWrite = 0;
let shape = null;

// Pedal parado (esperando salvar) ou com distância não expira: só some se a pessoa
// salvar ou descartar. A validade vale só para um início esquecido, sem nada gravado.
const valid = (s, now) => !!s && s.kind === 'ride' && typeof s.id === 'string' && Number.isFinite(s.startedAt)
  && (s.segmentStart == null || s.meters > 0 || now - (s.updatedAt || 0) <= STALE_MS);
const shapeOf = s => (s ? `${s.id}|${s.segmentStart == null}|${!!s.autoPaused}` : null);

function read(now = Date.now()) {
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    return valid(s, now) ? s : null;
  } catch {
    return null;
  }
}

function persist() {
  clearTimeout(timer);
  timer = null;
  lastWrite = Date.now();
  shape = shapeOf(cache);
  try {
    if (cache) localStorage.setItem(KEY, JSON.stringify(cache));
    else localStorage.removeItem(KEY);
  } catch { /* sem storage: segue só na memória */ }
}

if (typeof window !== 'undefined') {
  const flush = () => { if (timer) persist(); };
  window.addEventListener('pagehide', flush);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); });
}

export function getLiveRide() {
  if (cache === undefined) cache = read();
  return cache;
}

export function setLiveRide(next) {
  cache = next || null;
  const wait = PERSIST_EVERY_MS - (Date.now() - lastWrite);
  if (shapeOf(cache) !== shape || wait <= 0) persist();
  else if (!timer) timer = setTimeout(persist, wait);
  listeners.forEach(fn => fn());
  return cache;
}

export const updateLiveRide = fn => setLiveRide(fn(getLiveRide()));

export function subscribeLiveRide(fn) {
  listeners.add(fn);
  const onStorage = e => { if (e.key === KEY) { cache = read(); fn(); } };
  window.addEventListener('storage', onStorage);
  return () => { listeners.delete(fn); window.removeEventListener('storage', onStorage); };
}

export const useLiveRide = () => useSyncExternalStore(subscribeLiveRide, getLiveRide, () => null);

// Pedalando (ou na pausa automática): o app não recarrega nem troca a tela inteira.
export const isRideActive = () => {
  const s = getLiveRide();
  return !!s && (!isPaused(s) || !!s.autoPaused);
};

// Esquece a memória e a gravação pendente: a próxima leitura vem do aparelho.
export function resetLiveRideCache() { cache = undefined; clearTimeout(timer); timer = null; lastWrite = 0; shape = null; }

// Troca de conta (localData.js): o pedal da conta que saiu não pode ficar na memória.
if (typeof window !== 'undefined') {
  window.addEventListener(USER_DATA_EVENT, () => { resetLiveRideCache(); listeners.forEach(fn => fn()); });
}
