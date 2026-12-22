import { cleanRoute, kmPoints, worldPx, TILE_SIZE } from './route';
import { haversineM } from './geoTrack';
import { kmStep } from './mapStyle';
import { t } from '../../lib/i18n';

// A parte sem canvas do vídeo da corrida (runVideo.js): o relógio da animação,
// onde o corredor está em cada instante, as marcas de km e o zoom do mapa.

export const VIDEO = {
  W: 1080, H: 1920, FPS: 30, END: 15.5,
  RUN0: 2.4, RUN1: 12, // segundos do vídeo em que o percurso se desenha
  FIT_W: 880, FIT_H: 930, // área do percurso inteiro na tela
  OVER_Y: 790, FOLLOW_Y: 860, // altura do centro da câmera, aberta e seguindo
  TILT: 55 * Math.PI / 180, // inclinação da câmera seguindo a pessoa (0 = visto de cima)
  EYE: 2200, // distância do olho ao chão, em unidades de tela: define a perspectiva
  FAR: 2400, // até onde o chão aparece à frente; mais longe é neblina (limita blocos e memória)
};

const MAX_TILES = 200;
const clamp01 = v => Math.min(1, Math.max(0, v));

// Distância (km) e ritmo (s/km) num instante da corrida, pelos tempos de cada km.
// O trecho depois do último km completo anda no que sobrou de tempo e distância.
export function progressAt(run, sec) {
  const totalS = run.duration_s;
  const totalKm = run.distance_m / 1000;
  const s = Math.min(totalS, Math.max(0, sec));
  const avg = totalKm > 0 ? totalS / totalKm : 0;
  const splits = Array.isArray(run.splits) ? run.splits.filter(x => x > 0) : [];
  const sum = splits.reduce((a, b) => a + b, 0);
  if (!splits.length || splits.length > totalKm || sum > totalS) {
    return { km: totalS > 0 ? totalKm * s / totalS : 0, pace: avg };
  }
  let acc = 0;
  for (let i = 0; i < splits.length; i++) {
    if (s <= acc + splits[i]) return { km: i + (s - acc) / splits[i], pace: splits[i] };
    acc += splits[i];
  }
  const restKm = totalKm - splits.length;
  const restS = totalS - sum;
  if (!(restS > 0 && restKm > 0.01)) return { km: totalKm, pace: splits.at(-1) };
  return { km: splits.length + restKm * (s - sum) / restS, pace: restS / restKm };
}

// Trechos do percurso com o instante (s) de cada ponto. Percurso sem horário
// (corridas antigas) ganha um, proporcional à distância.
export function timedRoute(run) {
  const segs = cleanRoute(run.route);
  if (!segs.length) return [];
  if (segs.every(seg => seg.every((p, i) => p.length === 3 && (!i || p[2] >= seg[i - 1][2])))) return segs;
  let total = 0;
  const cum = segs.map(seg => seg.map((p, i) => {
    if (i) total += haversineM({ lat: seg[i - 1][0] / 1e5, lon: seg[i - 1][1] / 1e5 }, { lat: p[0] / 1e5, lon: p[1] / 1e5 });
    return total;
  }));
  return segs.map((seg, s) => seg.map((p, i) => [p[0], p[1], total > 0 ? run.duration_s * cum[s][i] / total : 0]));
}

// Onde o corredor está no instante `sec`: trecho, índice do próximo ponto e a
// posição interpolada. Entre dois trechos (pausa, zona de privacidade) fica no fim do anterior.
export function locate(segs, sec) {
  for (let s = segs.length - 1; s >= 0; s--) {
    const seg = segs[s];
    if (s > 0 && seg[0][2] > sec) continue;
    let lo = 0;
    let hi = seg.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (seg[m][2] <= sec) lo = m + 1; else hi = m; }
    if (lo === 0) return { s, i: 1, p: [seg[0][0], seg[0][1]] };
    if (lo === seg.length) return { s, i: seg.length, p: [seg.at(-1)[0], seg.at(-1)[1]] };
    const a = seg[lo - 1];
    const b = seg[lo];
    const f = (sec - a[2]) / (b[2] - a[2]);
    return { s, i: lo, p: [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f] };
  }
  return null;
}

// Relógios: `u` é quanto do desenho já passou (0 a 1). O ponto anda só pelo
// percurso salvo (sem as pontas escondidas); os números contam a corrida inteira.
export function clocks(segs, run, t_) {
  const u = clamp01((t_ - VIDEO.RUN0) / (VIDEO.RUN1 - VIDEO.RUN0));
  const t0 = segs[0][0][2];
  const t1 = segs.at(-1).at(-1)[2];
  return { u, routeSec: t0 + (t1 - t0) * u, runSec: run.duration_s * u };
}

// Marcas de km que caem no percurso visível, com o segundo do vídeo em que aparecem.
export function videoMarks(segs, run) {
  const splits = Array.isArray(run.splits) ? run.splits : [];
  const points = kmPoints(segs, splits);
  if (!points.length) return [];
  const t0 = segs[0][0][2];
  const span = segs.at(-1).at(-1)[2] - t0;
  if (!(span > 0)) return [];
  const fastest = splits.length > 1 ? splits.indexOf(Math.min(...splits)) + 1 : 0;
  let climb = 0;
  let best = 19;
  (Array.isArray(run.km_elev) ? run.km_elev : []).forEach((e, i) => {
    const net = (e?.[0] || 0) - (e?.[1] || 0);
    if (net > best && i < splits.length) { best = net; climb = i + 1; }
  });
  const step = kmStep(splits.length);
  const acc = [0];
  splits.forEach(x => acc.push(acc.at(-1) + x));
  return points
    .filter(m => m.km % step === 0 || m.km === fastest || m.km === climb)
    .map(m => ({
      p: m.p,
      at: VIDEO.RUN0 + clamp01((acc[m.km] - t0) / span) * (VIDEO.RUN1 - VIDEO.RUN0),
      hot: m.km === fastest,
      text: m.km === fastest ? t('⚡ Km {v1} · mais rápido', { v1: m.km })
        : m.km === climb ? t('⛰️ Km {v1} · subida', { v1: m.km }) : t('Km {v1}', { v1: m.km }),
    }));
}

const ease = v => { const x = clamp01(v); return x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2; };

// Câmera no segundo `t_` do vídeo: abre no percurso inteiro, desce até o
// corredor, segue e se afasta de novo no fim. Coordenadas em px do mapa no zoom do plano.
// Onde a câmera mira no segundo `t_`: a posição do corredor, suavizada.
function focusAt(plan, segs, run, t_) {
  let fx = 0;
  let fy = 0;
  for (let i = -12; i <= 12; i++) {
    const at = locate(segs, clocks(segs, run, t_ + i * 0.07).routeSec);
    const [x, y] = worldPx(at.p[0] / 1e5, at.p[1] / 1e5, plan.z);
    fx += x / 25;
    fy += y / 25;
  }
  return [fx, fy];
}

const wrapAngle = a => Math.atan2(Math.sin(a), Math.cos(a));

// Direção do movimento no segundo `t_` (0 = norte, leste = +90°). Sem andar
// (começo parado), usa o sentido geral do percurso.
function headingAt(plan, segs, run, t_, from, to) {
  const a = focusAt(plan, segs, run, t_ - 0.8);
  const b = focusAt(plan, segs, run, t_ + 0.8);
  let dx = b[0] - a[0];
  let dy = b[1] - a[1];
  if (Math.hypot(dx, dy) < 0.5) { dx = to[0] - from[0]; dy = to[1] - from[1]; }
  return Math.atan2(dx, -dy);
}

export function cameraAt(plan, segs, run, t_) {
  const k = ease((t_ - 1.6) / 1.4) * (1 - ease((t_ - 11.7) / 1.5));
  const [fx, fy] = focusAt(plan, segs, run, t_);
  // A câmera gira para o sentido da corrida ficar sempre para cima da tela. O ângulo é
  // reduzido a ±180° e entra pelo k: abre e fecha de norte para cima, pelo lado mais curto.
  let rot = 0;
  if (k > 0) {
    const pts = segs.flat();
    const first = worldPx(pts[0][0] / 1e5, pts[0][1] / 1e5, plan.z);
    const last = worldPx(pts.at(-1)[0] / 1e5, pts.at(-1)[1] / 1e5, plan.z);
    rot = k * wrapAngle(headingAt(plan, segs, run, t_, first, last));
  }
  const drift = 1 + 0.04 * (1 - clamp01(t_ / 2));
  const lerp = (a, b) => a + (b - a) * k;
  return {
    k,
    scale: lerp(plan.overScale * drift, plan.followScale),
    x: lerp(plan.center[0], fx),
    y: lerp(plan.center[1], fy),
    sy: lerp(VIDEO.OVER_Y, VIDEO.FOLLOW_Y),
    phi: VIDEO.TILT * k,
    rot,
  };
}

// Câmera inclinada: o chão visto em perspectiva. (u, v) são unidades de tela do
// chão em relação ao ponto de foco (u para a direita, v para baixo/perto).
// Com phi 0 é o mapa reto de antes (X = W/2 + u, Y = sy + v).
export function viewMap(cam) {
  const { W, H, EYE: D } = VIDEO;
  const phi = cam.phi || 0;
  const sin = Math.sin(phi);
  const cos = Math.cos(phi);
  const mAt = v => D / (D - Math.min(v, D * 0.6 / Math.max(sin, 1e-6)) * sin);
  // Do chão para a tela: [X, Y, m], m é o quanto o chão ali está ampliado.
  const toScreen = (u, v) => { const m = mAt(v); const vv = Math.min(v, D * 0.6 / Math.max(sin, 1e-6)); return [W / 2 + u * m, cam.sy + vv * cos * m, m]; };
  // Da linha da tela para o chão.
  const rowV = Y => { const a = Y - cam.sy; return a * D / (D * cos + a * sin); };
  const vTop = Math.max(rowV(0), -VIDEO.FAR);
  const vBot = rowV(H);
  // O mapa gira em volta do foco: do mapa (dx, dy, em px do mapa) para o chão (u, v).
  const rot = cam.rot || 0;
  const rc = Math.cos(rot);
  const rs = Math.sin(rot);
  const ground = (dx, dy) => [(dx * rc + dy * rs) * cam.scale, (-dx * rs + dy * rc) * cam.scale];
  return { phi, rot, mAt, toScreen, rowV, ground, vTop, vBot, halfU: W / 2 / mAt(vTop), horizonY: toScreen(0, vTop)[1] };
}

export function tilesInView(z, cam) {
  const { vTop, vBot, halfU, ground } = viewMap(cam);
  const rot = cam.rot || 0;
  const rc = Math.cos(rot);
  const rs = Math.sin(rot);
  const s = cam.scale;
  // Caixa (no mapa) que contém a vista, girada ou não.
  let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
  for (const [u, v] of [[-halfU, vTop], [halfU, vTop], [-halfU, vBot], [halfU, vBot]]) {
    const x = cam.x + (u * rc - v * rs) / s;
    const y = cam.y + (u * rs + v * rc) / s;
    left = Math.min(left, x); right = Math.max(right, x);
    top = Math.min(top, y); bottom = Math.max(bottom, y);
  }
  const out = [];
  const count = 2 ** z;
  const reach = TILE_SIZE * 0.7072 * s; // raio do bloco na tela
  for (let y = Math.floor(top / TILE_SIZE); y <= Math.floor(bottom / TILE_SIZE); y++) {
    if (y < 0 || y >= count) continue;
    for (let x = Math.floor(left / TILE_SIZE); x <= Math.floor(right / TILE_SIZE); x++) {
      if (rot) {
        // Girado, a caixa tem cantos vazios: só entram os blocos que tocam a vista.
        const [u, v] = ground((x + 0.5) * TILE_SIZE - cam.x, (y + 0.5) * TILE_SIZE - cam.y);
        if (Math.abs(u) > halfU + reach || v < vTop - reach || v > vBot + reach) continue;
      }
      out.push({ z, x, y });
    }
  }
  return out;
}

// Zoom dos blocos do mapa: o mais detalhado em que o vídeo inteiro cabe em
// MAX_TILES blocos (corrida longa usa um mapa mais aberto). `tiles`: o que baixar.
export function planVideo(segs, run) {
  const pts = segs.flat();
  let plan = null;
  for (let z = 17; z >= 3; z--) {
    const px = pts.map(p => worldPx(p[0] / 1e5, p[1] / 1e5, z));
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const [x, y] of px) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    const overScale = Math.min(VIDEO.FIT_W / Math.max(1, maxX - minX), VIDEO.FIT_H / Math.max(1, maxY - minY));
    // O zoom 17 fica só para percurso curto: nos outros a câmera seguiria perto demais.
    if (z === 17 && overScale < 1.3) continue;
    plan = {
      z,
      overScale: Math.min(overScale, 3.2),
      followScale: Math.max(2.05, Math.min(overScale, 3.2) * 1.5),
      center: [(minX + maxX) / 2, (minY + maxY) / 2],
    };
    const tiles = new Map();
    for (let f = 0; f <= VIDEO.END && tiles.size <= MAX_TILES; f += 0.2) {
      for (const tile of tilesInView(z, cameraAt(plan, segs, run, f))) tiles.set(`${tile.x}/${tile.y}`, tile);
    }
    plan.tiles = [...tiles.values()];
    if (plan.tiles.length <= MAX_TILES) return plan;
  }
  return plan;
}
