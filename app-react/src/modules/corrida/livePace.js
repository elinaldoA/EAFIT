import { haversineM } from './geoTrack';

// Ritmo "agora" da corrida ao vivo: o que Strava, Garmin e Nike mostram como
// ritmo atual. Usa só os últimos WINDOW_S segundos do percurso (cada ponto
// guarda o tempo da corrida em segundos, route.js), então reage a subidas e
// tiros sem a oscilação de leituras isoladas do GPS.

export const WINDOW_S = 30;
const MIN_SPAN_S = 8; // com menos tempo que isso a medida pula demais
const MIN_METERS = 15; // quase parado: ritmo não faz sentido

// Segundos por km do trecho final do último segmento do percurso, ou null.
export function currentPace(route, scale = 1e5) {
  const seg = Array.isArray(route) ? route.at(-1) : null;
  if (!Array.isArray(seg) || seg.length < 2) return null;
  const last = seg.at(-1);
  if (!Number.isFinite(last[2])) return null;
  const to = p => ({ lat: p[0] / scale, lon: p[1] / scale });
  let meters = 0;
  let from = last;
  for (let i = seg.length - 2; i >= 0; i--) {
    const p = seg[i];
    if (!Number.isFinite(p[2])) break;
    meters += haversineM(to(p), to(seg[i + 1]));
    from = p;
    if (last[2] - p[2] >= WINDOW_S) break;
  }
  const span = last[2] - from[2];
  if (span < MIN_SPAN_S || meters < MIN_METERS) return null;
  const pace = span / (meters / 1000);
  // Fora do humano (parado de pé ou GPS maluco): não mostra.
  return pace >= 90 && pace <= 1800 ? Math.round(pace) : null;
}

// Cor do ritmo atual contra o ritmo médio: 'fast' (mais de 8% mais rápido),
// 'slow' (mais de 8% mais lento) ou 'even'.
export function paceTrend(now, avg) {
  if (!Number.isFinite(now) || !Number.isFinite(avg) || avg <= 0) return 'even';
  const r = now / avg;
  return r < 0.92 ? 'fast' : r > 1.08 ? 'slow' : 'even';
}

// Previsão da meta da sessão (km ou minutos) no ritmo médio até agora.
// { kind: 'km', leftM, etaS } (quanto falta e em que tempo de corrida termina),
// { kind: 'min', leftS, extraM } (quanto falta e quantos metros a mais até o fim),
// { done: true } com a meta batida, ou null sem meta ou sem dado para prever.
const MIN_PROJECT_M = 300;
const MIN_PROJECT_S = 60;
export function goalProjection(session, meters, elapsedS) {
  if (!session || !(elapsedS > 0)) return null;
  if (session.km > 0) {
    const leftM = session.km * 1000 - meters;
    if (leftM <= 0) return { done: true };
    if (meters < MIN_PROJECT_M || elapsedS < MIN_PROJECT_S) return null;
    return { kind: 'km', leftM, etaS: Math.round(elapsedS + (leftM / meters) * elapsedS) };
  }
  if (session.minutes > 0) {
    const leftS = session.minutes * 60 - elapsedS;
    if (leftS <= 0) return { done: true };
    if (meters < MIN_PROJECT_M || elapsedS < MIN_PROJECT_S) return null;
    return { kind: 'min', leftS: Math.ceil(leftS), extraM: Math.round((meters / elapsedS) * leftS) };
  }
  return null;
}
