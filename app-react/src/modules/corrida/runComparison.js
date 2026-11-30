import { paceSeconds, formatClock, runTitle } from './runs';
import { cleanHr } from './heartRate';

// Comparar duas corridas da própria pessoa (só leitura, nada vai ao banco): tempo, distância,
// ritmo, frequência cardíaca, subida e, havendo GPS nas duas, o tempo de cada km lado a lado.

const num = v => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Number(v) : null);
const diff = (a, b) => (a === null || b === null ? null : a - b);

// Quem foi melhor: 'a', 'b' ou null (empate ou sem dado). `lowerWins`: menor é melhor (tempo, ritmo).
function winner(delta, lowerWins) {
  if (delta === null || delta === 0) return null;
  return (delta < 0) === lowerWins ? 'a' : 'b';
}

// Só os km inteiros que as duas corridas têm. cada linha: { km, a, b, delta (a - b, em s), winner }.
export function compareSplits(a, b) {
  const sa = Array.isArray(a?.splits) ? a.splits : [];
  const sb = Array.isArray(b?.splits) ? b.splits : [];
  const n = Math.min(sa.length, sb.length);
  const rows = [];
  for (let i = 0; i < n; i++) {
    const x = num(sa[i]);
    const y = num(sb[i]);
    if (x === null || y === null) continue;
    rows.push({ km: i + 1, a: x, b: y, delta: x - y, winner: winner(x - y, true) });
  }
  return rows;
}

export function compareRuns(a, b) {
  const paceA = paceSeconds(a.duration_s, a.distance_m);
  const paceB = paceSeconds(b.duration_s, b.distance_m);
  const hrA = cleanHr(a.hr);
  const hrB = cleanHr(b.hr);
  const splits = compareSplits(a, b);
  const paceDelta = diff(paceA, paceB);
  return {
    distanceDelta: diff(num(a.distance_m), num(b.distance_m)), // metros
    durationDelta: diff(num(a.duration_s), num(b.duration_s)), // segundos
    paceA, paceB, paceDelta, paceWinner: winner(paceDelta, true),
    hrDelta: diff(hrA?.avg ?? null, hrB?.avg ?? null),
    elevDelta: diff(num(a.elev_gain_m), num(b.elev_gain_m)),
    splits,
    fasterKms: { a: splits.filter(s => s.winner === 'a').length, b: splits.filter(s => s.winner === 'b').length },
    // Distâncias muito diferentes: comparar tempo total engana, o ritmo é o que vale.
    sameDistance: a.distance_m > 0 && b.distance_m > 0 && Math.abs(a.distance_m - b.distance_m) / Math.max(a.distance_m, b.distance_m) <= 0.1,
  };
}

// "+0:12", "−1:05" ou "=" (segundos de diferença).
export function formatDelta(seconds) {
  if (seconds === null || seconds === undefined) return '–';
  const s = Math.round(seconds);
  if (s === 0) return '=';
  return `${s > 0 ? '+' : '−'}${formatClock(Math.abs(s))}`;
}

// Sugestão inicial do par: a corrida mais recente e a anterior de distância parecida
// (senão, simplesmente a anterior). `runs` vem da mais nova para a mais antiga.
export function defaultPair(runs) {
  const list = (runs || []).filter(r => !r.pending);
  if (list.length < 2) return null;
  const [latest, ...rest] = list;
  const similar = rest.find(r => latest.distance_m > 0 && Math.abs(r.distance_m - latest.distance_m) / latest.distance_m <= 0.15);
  return [latest, similar || rest[0]];
}

export const runLabel = run => `${run.run_date} · ${runTitle(run)}`;
