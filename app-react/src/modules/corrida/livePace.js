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
