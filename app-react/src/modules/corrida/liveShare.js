import { db } from '../../lib/supabase';
import { LANDING_URL } from '../../lib/links';
import { elapsedMs, isPaused } from './liveRun';

// Acompanhar ao vivo: a transmissão da corrida em andamento para quem tem o
// link (página vivo.html; banco em 20270322010000_run_live_share.sql). Fica
// guardada no aparelho para continuar depois de o app fechar e reabrir:
// { token, runId, ending? }. `ending`: a corrida acabou e o servidor ainda não
// confirmou o encerramento (sem rede).

export const SEND_EVERY_MS = 20000;
const KEY = 'run_live_share';
const listeners = new Set();

function read() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    return s?.token && s?.runId ? s : null;
  } catch {
    return null;
  }
}

let cache;
export const getShare = () => (cache === undefined ? (cache = read()) : cache);

function setShare(next) {
  cache = next;
  try {
    if (next) localStorage.setItem(KEY, JSON.stringify(next));
    else localStorage.removeItem(KEY);
  } catch { /* sem storage: vale enquanto o app estiver aberto */ }
  listeners.forEach(fn => fn());
}

export function subscribeShare(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

// O código vai depois do #: não aparece em registro de servidor.
// kind 'walk' (EAFIT Walk) só muda os textos da página.
export const shareUrl = (token, kind = 'run') => `${LANDING_URL}app/vivo.html${kind === 'walk' ? '?m=walk' : ''}#${token}`;

// Última posição do percurso ([lat, lon] em 1e-5 grau, route.js).
export function positionPayload(run, now = Date.now()) {
  const point = run.route?.at(-1)?.at(-1);
  return {
    p_lat: point ? point[0] / 1e5 : null,
    p_lon: point ? point[1] / 1e5 : null,
    p_meters: Math.round(run.meters || 0),
    p_elapsed_ms: Math.round(elapsedMs(run, now)),
    // Pausa automática é o app percebendo que a pessoa parou: o aviso de
    // "parado" precisa continuar valendo, então não conta como pausa.
    p_paused: isPaused(run) && !run.autoPaused,
  };
}

let lastSent = 0;
let lastPaused = null;

// Manda a posição, no máximo a cada SEND_EVERY_MS (pausar e retomar vão na hora).
export async function sendPosition(run, { force = false, now = Date.now() } = {}) {
  const share = getShare();
  if (!share || share.ending || share.runId !== run?.id) return;
  const payload = positionPayload(run, now);
  if (!force && payload.p_paused === lastPaused && now - lastSent < SEND_EVERY_MS) return;
  lastSent = now;
  lastPaused = payload.p_paused;
  const { data, error } = await db.rpc('update_live_share', { p_token: share.token, ...payload });
  // Sem rede: a próxima leva a posição mais recente. false = o link não existe mais.
  if (!error && data === false && getShare()?.token === share.token) setShare(null);
}

export async function startShare(run) {
  const { data, error } = await db.rpc('start_live_share');
  if (error || !data) throw error || new Error('sem código');
  setShare({ token: data, runId: run.id });
  await sendPosition(run, { force: true });
}

export async function endShare() {
  const share = getShare();
  if (!share) return;
  if (!share.ending) setShare({ ...share, ending: true });
  const { error } = await db.rpc('finish_live_share', { p_token: share.token });
  if (!error && getShare()?.token === share.token) setShare(null);
}

// Só para testes.
export function resetShareCache() { cache = undefined; lastSent = 0; lastPaused = null; }
