import { useSyncExternalStore } from 'react';
import { startRun, pauseRun, resumeRun, setDistance, addSteps, addRoutePoint, elapsedMs, isPaused, autoPauseRun, autoResumeRun } from '../corrida/liveRun';
import { privateRoute } from '../corrida/route';
import { toDay, walkSteps } from './walks';

// Caminhada ao vivo do EAFIT Walk. Usa as mesmas contas puras da corrida
// (cronômetro com pausa, distância somada do GPS, passos do acelerômetro) e uma
// loja própria no aparelho, para sobreviver a recarregar a página e para não
// misturar com a corrida em andamento. Além do tempo, da distância e dos passos, guarda
// o percurso no aparelho; ao salvar, ele sai sem os 200 m das pontas e sem as zonas de
// privacidade (corrida/route.js).

export { elapsedMs, isPaused, pauseRun, resumeRun, setDistance, addSteps, addRoutePoint, autoPauseRun, autoResumeRun };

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
export const liveSteps = w => walkSteps({ steps: w.steps > 0 ? w.steps : null, distance_m: w.meters });

// Linha para salvar (walks.js). `meters` e `steps` permitem corrigir no fim
// (GPS que falhou, contador sem sensor). Passos sem leitura ficam nulos e o app estima pela distância.
export function finishWalk(s, { now = Date.now(), meters, steps, notes = '', visibility = 'amigos', zones = [] } = {}) {
  const durationS = Math.max(1, Math.min(86400, Math.round(elapsedMs(s, now) / 1000)));
  const distance = Math.max(0, Math.min(200000, Math.round(meters != null ? meters : s.meters)));
  const counted = Number.isFinite(steps) ? steps : (s.steps || 0);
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

// Só para testes.
export function resetLiveWalkCache() { cache = undefined; }
