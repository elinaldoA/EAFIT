import { useSyncExternalStore } from 'react';
import { USER_DATA_EVENT } from '../../lib/userDataEvent';
import { startRun, pauseRun, resumeRun, setDistance, addSteps as addAccelSteps, addRoutePoint, elapsedMs, isPaused, autoPauseRun, autoResumeRun } from '../corrida/liveRun';
import { privateRoute } from '../corrida/route';
import { toDay, walkSteps, STRIDE_M } from './walks';

// Caminhada ao vivo do EAFIT Walk. Usa as mesmas contas puras da corrida
// (cronômetro com pausa, distância somada do GPS, passos do acelerômetro) e uma
// loja própria no aparelho, para sobreviver a recarregar a página e para não
// misturar com a corrida em andamento. Além do tempo, da distância e dos passos, guarda
// o percurso no aparelho; ao salvar, ele sai sem os 200 m das pontas e sem as zonas de
// privacidade (corrida/route.js).

export { elapsedMs, isPaused, pauseRun, resumeRun, setDistance, addRoutePoint, autoPauseRun, autoResumeRun };

// Passos do acelerômetro. Com o sensor de passos do aparelho respondendo (s.hw), ele manda sozinho.
export const addSteps = (s, steps, ms) => (s?.hw ? s : addAccelSteps(s, steps, ms));

// Leitura do sensor de passos do Android (lib/stepSensor.js): `total` é o contador acumulado
// desde que o celular ligou e `first` o valor dele quando começamos a escutar. Somamos a
// diferença entre leituras, então os passos dados com a tela apagada ou o app suspenso entram
// na leitura seguinte. `seg` é o trecho em que a leitura foi pedida: resposta atrasada de um
// trecho antigo é descartada, e a primeira leitura de um trecho novo só marca o ponto de
// partida (o que se andou na pausa não conta).
export function addSensorSteps(s, reading, seg) {
  const total = reading?.total;
  if (!s || !Number.isFinite(total)) return s;
  if (!isPaused(s) && s.segmentStart !== seg) return s;
  const prev = s.hw;
  let from = total;
  if (prev?.seg === seg) from = prev.last;
  else if (!prev && !s.activeMs && Number.isFinite(reading.first)) from = reading.first;
  const steps = (prev ? s.steps || 0 : 0) + Math.max(0, total - from);
  return { ...s, steps, hw: { seg, last: total } };
}

const KEY = 'eafit_live_walk';
// Caminhada sem sinal há mais tempo que isso é resto de um app fechado no meio.
export const STALE_MS = 24 * 60 * 60 * 1000;

export const startWalk = (opts, now = Date.now()) => ({ ...startRun({ gps: true, ...opts }, now), kind: 'walk' });

const listeners = new Set();
let cache;

const valid = (s, now) => !!s && s.kind === 'walk' && typeof s.id === 'string' && Number.isFinite(s.startedAt) && now - (s.updatedAt || 0) <= STALE_MS;

function read(now = Date.now()) {
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    return valid(s, now) ? s : null;
  } catch {
    return null;
  }
}

export function getLiveWalk() {
  if (cache === undefined) cache = read();
  return cache;
}

export function setLiveWalk(next) {
  cache = next || null;
  try {
    if (cache) localStorage.setItem(KEY, JSON.stringify(cache));
    else localStorage.removeItem(KEY);
  } catch { /* sem storage: segue só na memória */ }
  listeners.forEach(fn => fn());
  return cache;
}

export const updateLiveWalk = fn => setLiveWalk(fn(getLiveWalk()));

export function subscribeLiveWalk(fn) {
  listeners.add(fn);
  const onStorage = e => { if (e.key === KEY) { cache = read(); fn(); } };
  window.addEventListener('storage', onStorage);
  return () => { listeners.delete(fn); window.removeEventListener('storage', onStorage); };
}

export const useLiveWalk = () => useSyncExternalStore(subscribeLiveWalk, getLiveWalk, () => null);

// Caminhando (ou parada na pausa automática): o app não recarrega nem troca a tela inteira.
export const isWalkActive = () => {
  const s = getLiveWalk();
  return !!s && !isPaused(s);
};

// Passos da caminhada: os do contador do aparelho ou, sem sensor, estimados pela distância.
// O acelerômetro para de ler com a tela apagada e o GPS não: uma contagem bem abaixo do que a
// distância pede é parcial, e vale a estimativa. Do sensor do aparelho só se recusa o impossível.
const CHECK_FROM_M = 200;
const MAX_STRIDE_M = 1.5;
const ACCEL_MIN_SHARE = 0.85;

// Passos contados que dá para usar; null = estimar pela distância.
export function measuredSteps(w) {
  if (!(w.steps > 0)) return null;
  const m = w.meters || 0;
  if (m >= CHECK_FROM_M && w.steps < (w.hw ? m / MAX_STRIDE_M : (m / STRIDE_M) * ACCEL_MIN_SHARE)) return null;
  return Math.round(w.steps);
}

export const liveSteps = w => walkSteps({ steps: measuredSteps(w), distance_m: w.meters });

// Linha para salvar (walks.js). `meters` e `steps` permitem corrigir no fim
// (GPS que falhou, contador sem sensor). Passos sem leitura ficam nulos e o app estima pela distância.
export function finishWalk(s, { now = Date.now(), meters, steps, notes = '', visibility = 'amigos', zones = [] } = {}) {
  const durationS = Math.max(1, Math.min(86400, Math.round(elapsedMs(s, now) / 1000)));
  const distance = Math.max(0, Math.min(200000, Math.round(meters != null ? meters : s.meters)));
  const counted = Number.isFinite(steps) ? steps : (measuredSteps(s) || 0);
  return {
    client_id: s.id,
    walk_date: toDay(new Date(s.startedAt)),
    duration_s: durationS,
    distance_m: distance,
    steps: counted > 0 ? Math.min(200000, Math.round(counted)) : null,
    notes: String(notes || '').trim().slice(0, 500) || null,
    source: 'ao_vivo',
    route: privateRoute(s.route, zones),
    visibility: visibility === 'privado' ? 'privado' : 'amigos',
  };
}

export function resetLiveWalkCache() { cache = undefined; }

// Troca de conta (localData.js): a caminhada da conta que saiu não pode ficar na memória.
if (typeof window !== 'undefined') {
  window.addEventListener(USER_DATA_EVENT, () => { resetLiveWalkCache(); listeners.forEach(fn => fn()); });
}
