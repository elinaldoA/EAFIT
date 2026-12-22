import { Output, Mp4OutputFormat, BufferTarget, CanvasSource, canEncodeVideo } from 'mediabunny';
import { cardKit } from '../../lib/shareCard';
import { myRefCode } from '../../lib/myRef';
import { trackFeature } from '../../lib/tracking';
import { t } from '../../lib/i18n';
import { worldPx, TILE_SIZE } from './route';
import { tileSrc } from './mapStyle';
import { runTitle, formatPace, formatClock, formatKm, paceSeconds } from './runs';
import { walkTitle } from '../caminhada/walkShareCard';
import { formatSteps, walkSteps, formatKm as formatWalkKm, formatDuration } from '../caminhada/walks';
import { VIDEO, progressAt, timedRoute, locate, clocks, videoMarks, cameraAt, tilesInView, planVideo, viewMap } from './runVideoData';

// Vídeo 9:16 da corrida ou da caminhada (~15 s), gerado no aparelho: o percurso se
// desenha no mapa com a câmera seguindo a pessoa e fecha com os números.
// Usa o percurso como foi salvo, ou seja, sem as pontas e as zonas de privacidade.
// Este módulo carrega o codificador de MP4: importe só com import() (RunVideoShare.jsx).
const {
  PAD_X, FONT, shareImageBlob, cardUrl, formatCardDate, setTracking, roundedRectPath,
  STORY_THEMES, drawStoryTop, drawStoryKicker, drawStoryHero, drawStoryStats, drawStoryTitle,
} = cardKit;

const { W, H, FPS, END } = VIDEO;

// O que muda entre Run e Walk: cores, textos e os números da tela.
const KINDS = {
  run: {
    theme: STORY_THEMES.run,
    core: '#e0f2fe',
    pulse: '56,189,248',
    base: '#06101a',
    textAccent: '#fb923c', // textos pequenos: o azul some sobre o mapa claro
    label: () => t('Corrida'),
    date: run => (run.started_at ? new Date(run.started_at) : new Date(`${run.run_date}T12:00:00`)),
    kicker: () => t('MINHA CORRIDA'),
    title: runTitle,
    done: () => t('CORRIDA CONCLUÍDA'),
    cta: () => t('Corra com o EAFIT Run'),
    live(run, clock) {
      const now = progressAt(run, clock.runSec);
      return {
        value: formatKm(now.km * 1000),
        unit: t('km').toUpperCase(),
        stats: [
          [formatClock(Math.round(clock.runSec)), t('tempo')],
          [clock.u > 0 && now.pace > 0 ? formatPace(Math.round(now.pace)) : '--', t('ritmo /km')],
          ...(run.kcal ? [[String(Math.round(run.kcal * clock.u)), t('kcal')]] : []),
        ],
      };
    },
    final: (run, u) => ({
      value: formatKm(run.distance_m * u),
      unit: t('km').toUpperCase(),
      stats: [
        [formatPace(paceSeconds(run.duration_s, run.distance_m)), t('ritmo /km')],
        [formatClock(run.duration_s), t('tempo')],
        ...(run.kcal ? [[String(run.kcal), t('kcal')]] : []),
      ],
    }),
    event: 'share_run_video',
    file: 'minha-corrida.mp4',
    shareTitle: () => t('Minha corrida'),
    shareText: (run, link) => t('{v1} km de corrida no EAFIT Run 🏃 Corra com a gente: {v2}', { v1: formatKm(run.distance_m), v2: link }),
  },
  walk: {
    theme: STORY_THEMES.walk,
    core: '#d1fae5',
    pulse: '52,211,153',
    base: '#06140f',
    textAccent: '#fb923c', // igual ao Run: o verde some sobre o mapa claro
    label: () => t('Caminhada'),
    date: walk => new Date(`${walk.walk_date}T12:00:00`),
    kicker: () => t('MINHA CAMINHADA'),
    title: walkTitle,
    done: () => t('CAMINHADA CONCLUÍDA'),
    cta: () => t('Caminhe com o EAFIT Walk'),
    live: (walk, clock) => ({
      value: stepsText(walk, clock.u),
      unit: t('PASSOS'),
      stats: [
        [`${formatWalkKm(walk.distance_m * clock.u)} km`, t('distância')],
        [formatClock(Math.round(clock.runSec)), t('tempo')],
      ],
    }),
    final: (walk, u) => ({
      value: stepsText(walk, u),
      unit: t('PASSOS'),
      stats: [
        [`${formatWalkKm(walk.distance_m)} km`, t('distância')],
        [formatDuration(walk.duration_s), t('tempo')],
      ],
    }),
    event: 'share_walk_video',
    file: 'minha-caminhada.mp4',
    shareTitle: () => t('Minha caminhada'),
    shareText: (walk, link) => t('Caminhei {km} km em {tempo} no EAFIT Walk 🚶 Venha caminhar comigo: {link}', { km: formatWalkKm(walk.distance_m), tempo: formatDuration(walk.duration_s), link }),
  },
};

// Sem contador de passos o número é estimado pela distância, e o vídeo diz isso com o ≈.
const stepsText = (walk, u) => (walk.steps == null ? '≈ ' : '') + formatSteps(walkSteps(walk) * u);

// Altura (em px de tela) a que o percurso e o corredor flutuam sobre o chão na vista inclinada.
const LIFT = 10;
const clamp01 = v => Math.min(1, Math.max(0, v));
const ease = v => { const x = clamp01(v); return x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2; };

function loadTile(tile) {
  return new Promise(resolve => {
    const img = new Image();
    const done = value => { clearTimeout(timer); resolve(value); };
    const timer = setTimeout(() => done(null), 12000);
    img.crossOrigin = 'anonymous';
    img.onload = () => done(img);
    img.onerror = () => done(null);
    img.src = tileSrc(tile);
  });
}

// Poucos pedidos por vez: o servidor de mapas pede uso moderado.
async function loadTiles(list, signal, onStep) {
  const out = new Map();
  let next = 0;
  let done = 0;
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (next < list.length && !signal?.aborted) {
      const tile = list[next++];
      const img = await loadTile(tile);
      if (img) out.set(`${tile.x}/${tile.y}`, img);
      onStep(++done / list.length);
    }
  }));
  return out;
}

async function topLayer(run, K) {
  const layer = document.createElement('canvas');
  layer.width = W;
  layer.height = 330;
  const ctx = layer.getContext('2d');
  const shade = ctx.createLinearGradient(0, 0, 0, 330);
  shade.addColorStop(0, 'rgba(5,6,9,0.42)');
  shade.addColorStop(1, 'rgba(5,6,9,0)');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, W, 330);
  await drawStoryTop(ctx, K.theme, formatCardDate(K.date(run)), { label: K.label() });
  return layer;
}

// Chão do mapa: os blocos são montados num canvas "visto de cima" (ground) e depois
// copiados linha a linha para a tela, cada uma mais larga quanto mais longe: é isso que
// dá a perspectiva sem WebGL. Sem inclinação, é o mapa reto de sempre.
const GROUND_W = 1760;
const GROUND_H = 2480;

function paintGround(ctx, ground, view, cam, tiles, plan, K) {
  const base = tiles.size ? '#f2efe9' : K.base;
  const { vTop, vBot, halfU, rowV, mAt } = view;
  const s = cam.scale;
  // Pixels do canvas do chão por unidade de tela (1 = nítido; menos quando a vista é grande).
  const g = Math.min(1, GROUND_W / (2 * halfU), GROUND_H / (vBot - vTop));
  const gctx = ground.getContext('2d');
  gctx.setTransform(1, 0, 0, 1, 0, 0);
  gctx.fillStyle = base;
  gctx.fillRect(0, 0, GROUND_W, GROUND_H);
  // Mapa -> canvas do chão, já girado: u = s(dx·cos + dy·sen), v = s(-dx·sen + dy·cos).
  const rc = Math.cos(view.rot);
  const rs = Math.sin(view.rot);
  const [u0, v0] = view.ground(-cam.x, -cam.y);
  gctx.setTransform(g * s * rc, -g * s * rs, g * s * rs, g * s * rc, g * (u0 + halfU), g * (v0 - vTop));
  gctx.imageSmoothingQuality = 'high';
  const seam = 1.5 / (g * s);
  for (const tile of tilesInView(plan.z, cam)) {
    const img = tiles.get(`${tile.x}/${tile.y}`);
    if (img) gctx.drawImage(img, tile.x * TILE_SIZE, tile.y * TILE_SIZE, TILE_SIZE + seam, TILE_SIZE + seam);
  }

  // Copia em pixels do aparelho (sem escala), uma linha inteira por vez: sem frestas.
  const dev = ctx.getTransform();
  const k = dev.a;
  const cw = ctx.canvas.width;
  const ch = ctx.canvas.height;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, cw, ch);
  ctx.imageSmoothingQuality = 'high';
  for (let yd = Math.max(0, Math.ceil(view.horizonY * k)); yd < ch; yd++) {
    const v0 = rowV(yd / k);
    const v1 = rowV((yd + 1) / k);
    const m = mAt(v0);
    const sw = VIDEO.W / m * g;
    const sx = (halfU - VIDEO.W / 2 / m) * g;
    const sy = (v0 - vTop) * g;
    ctx.drawImage(ground, sx, sy, sw, Math.max(0.5, (v1 - v0) * g), 0, yd, cw, 1);
  }
  ctx.restore();
}

export function frameDrawer(ctx, { run, K, segs, plan, tiles, top, refCode }) {
  const THEME = K.theme;
  const TXT = K.textAccent ? { ...THEME, accent: K.textAccent } : THEME;
  const marks = videoMarks(segs, run);
  const px = segs.map(seg => seg.map(p => worldPx(p[0] / 1e5, p[1] / 1e5, plan.z)));
  const ground = document.createElement('canvas');
  ground.width = GROUND_W;
  ground.height = GROUND_H;
  return time => {
    const cam = cameraAt(plan, segs, run, time);
    const view = viewMap(cam);
    const { phi } = view;
    const tilt = phi / VIDEO.TILT;
    paintGround(ctx, ground, view, cam, tiles, plan, K);
    if (tiles.size) {
      // Neblina no fundo do mapa inclinado: o longe some devagar em vez de cortar seco.
      if (tilt > 0.01) {
        const hy = Math.max(0, view.horizonY);
        const fog = ctx.createLinearGradient(0, hy, 0, hy + 560);
        fog.addColorStop(0, `rgba(242,239,233,${0.95 * tilt})`);
        fog.addColorStop(1, 'rgba(242,239,233,0)');
        ctx.fillStyle = fog;
        ctx.fillRect(0, 0, W, hy + 560);
      }
      ctx.fillStyle = 'rgba(5,10,18,0.24)';
      ctx.fillRect(0, 0, W, H);
    }

    // Do mapa para a tela, já em perspectiva. `lift` ergue o ponto (percurso e corredor
    // flutuam um pouco acima do chão, com sombra embaixo).
    const scr = ([x, y], lift = 0) => {
      const [X, Y, m] = view.toScreen(...view.ground(x - cam.x, y - cam.y));
      return [X, Y - lift * m * tilt, m];
    };
    const world = p => worldPx(p[0] / 1e5, p[1] / 1e5, plan.z);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (const seg of px) seg.forEach((q, i) => { const [x, y] = scr(q); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); });
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 5;
    ctx.stroke();

    const clock = clocks(segs, run, time);
    const here = locate(segs, clock.routeSec);
    if (clock.u > 0) {
      // O trecho já corrido, desde o começo até o corredor.
      const trace = lift => {
        ctx.beginPath();
        for (let k = 0; k <= here.s; k++) {
          const end = k === here.s ? here.i : px[k].length;
          for (let i = 0; i < end; i++) { const [x, y] = scr(px[k][i], lift); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); }
          if (k === here.s) ctx.lineTo(...scr(world(here.p), lift));
        }
      };
      if (tilt > 0.01) {
        // Sombra no chão, sob o traço que flutua.
        trace(0);
        ctx.save();
        ctx.globalAlpha = 0.45 * tilt;
        ctx.strokeStyle = '#000000';
        ctx.lineWidth = 16;
        ctx.filter = 'blur(7px)';
        ctx.stroke();
        ctx.restore();
      }
      trace(LIFT);
      ctx.save();
      ctx.shadowColor = THEME.accent;
      ctx.shadowBlur = 34;
      ctx.strokeStyle = THEME.accent;
      ctx.lineWidth = 15;
      ctx.stroke();
      ctx.restore();
      ctx.strokeStyle = K.core;
      ctx.lineWidth = 5;
      ctx.stroke();
    }

    for (const m of marks) {
      if (time < m.at) continue;
      const [x, y, zoom] = scr(world(m.p), LIFT);
      const u = clamp01((time - m.at) / 0.45);
      const pop = 1 + 2.2 * (u - 1) ** 3 + 1.2 * (u - 1) ** 2;
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(Math.min(1.25, Math.max(0.8, zoom)), Math.min(1.25, Math.max(0.8, zoom)));
      ctx.globalAlpha = u;
      ctx.beginPath();
      ctx.arc(0, 0, 15, 0, Math.PI * 2);
      ctx.fillStyle = m.hot ? '#facc15' : '#ffffff';
      ctx.fill();
      ctx.lineWidth = 6;
      ctx.strokeStyle = THEME.deep;
      ctx.stroke();
      const show = cam.k > 0.5 ? 1 - clamp01((time - m.at - 2.2) / 0.5) : 0;
      if (show > 0 && pop > 0) {
        ctx.globalAlpha = u * show;
        ctx.scale(pop, pop);
        ctx.font = `800 38px ${FONT}`;
        const w = ctx.measureText(m.text).width + 56;
        roundedRectPath(ctx, -w / 2, -112, w, 70, 35);
        ctx.fillStyle = m.hot ? '#facc15' : THEME.deep;
        ctx.fill();
        ctx.fillStyle = m.hot ? '#111827' : '#ffffff';
        ctx.textAlign = 'center';
        ctx.fillText(m.text, 0, -64);
      }
      ctx.restore();
    }

    if (time > VIDEO.RUN0 - 0.3 && time < 13.2) {
      const [gx, gy, zoom] = scr(world(here.p));
      const x = gx;
      const y = gy - LIFT * zoom * tilt;
      const phase = (time * 1.3) % 1;
      const flat = Math.cos(phi);
      // Sombra e onda ficam no chão (achatadas pela inclinação); o ponto flutua.
      const ring = (r, fill) => { ctx.beginPath(); ctx.ellipse(gx, gy, r * zoom, r * zoom * flat, 0, 0, Math.PI * 2); ctx.fillStyle = fill; ctx.fill(); };
      if (tilt > 0.01) ring(30, `rgba(0,0,0,${0.35 * tilt})`);
      ring(30 + 70 * phase, `rgba(${K.pulse},${0.4 * (1 - phase)})`);
      const dot = (r, fill) => { ctx.beginPath(); ctx.arc(x, y, r * Math.min(1.25, Math.max(0.8, zoom)), 0, Math.PI * 2); ctx.fillStyle = fill; ctx.fill(); };
      dot(27, '#ffffff');
      dot(18, THEME.deep);
    }

    ctx.drawImage(top, 0, 0);
    // Faixa de baixo só o bastante para os números ficarem legíveis; o mapa continua visível.
    const shade = ctx.createLinearGradient(0, 1200, 0, H);
    shade.addColorStop(0, 'rgba(5,6,9,0)');
    shade.addColorStop(0.5, 'rgba(5,6,9,0.28)');
    shade.addColorStop(1, 'rgba(5,6,9,0.5)');
    ctx.fillStyle = shade;
    ctx.fillRect(0, 1200, W, H - 1200);

    ctx.save();
    const intro = ease((time - 0.25) / 0.7) * (1 - ease((time - 1.9) / 0.5));
    if (intro > 0) {
      ctx.globalAlpha = intro;
      const dy = 40 * (1 - ease((time - 0.25) / 0.7));
      drawStoryKicker(ctx, TXT, K.kicker(), 1530 + dy);
      drawStoryTitle(ctx, K.title(run), 1650 + dy, 96);
    }
    const live = ease((time - 2.1) / 0.5) * (1 - ease((time - 11.9) / 0.4));
    if (live > 0) {
      ctx.globalAlpha = live;
      const now = K.live(run, clock);
      drawStoryHero(ctx, TXT, now.value, now.unit, 1640, 260);
      drawStoryStats(ctx, TXT, now.stats, 1688);
    }
    const outro = ease((time - 12.5) / 0.8);
    if (outro > 0) {
      ctx.globalAlpha = outro;
      const dy = 50 * (1 - outro);
      const end = K.final(run, ease((time - 12.5) / 1.2));
      drawStoryKicker(ctx, TXT, K.done(), 1328 + dy);
      drawStoryHero(ctx, TXT, end.value, end.unit, 1620 + dy, 320);
      drawStoryStats(ctx, TXT, end.stats, 1680 + dy, { size: 64 });
      ctx.textAlign = 'left';
      ctx.font = `800 28px ${FONT}`;
      ctx.fillStyle = '#ffffff';
      ctx.fillText(K.cta(), PAD_X, 1868);
      ctx.textAlign = 'right';
      ctx.fillStyle = TXT.accent;
      ctx.font = `600 26px ${FONT}`;
      ctx.fillText(refCode ? refCode.toUpperCase() + ' · eafit.com.br' : 'eafit.com.br', W - PAD_X, 1868);
    }
    ctx.restore();

    if (tiles.size) {
      ctx.textAlign = 'right';
      ctx.font = `500 18px ${FONT}`;
      ctx.fillStyle = 'rgba(255,255,255,0.45)';
      setTracking(ctx, 0);
      ctx.fillText('© OpenStreetMap', W - PAD_X, 1906);
    }
    ctx.textAlign = 'left';
  };
}

const abortError = () => new DOMException('Video canceled', 'AbortError');

// Tamanhos tentados, do melhor para o que celular mais fraco codifica.
const SIZES = [[1080, 1920, 6e6], [720, 1280, 3.5e6]];

// `kind`: 'run' (linha de runs) ou 'walk' (linha de walks).
export async function renderRunVideo(run, { kind = 'run', signal, onProgress = () => {}, refCode = myRefCode() } = {}) {
  const K = KINDS[kind];
  const segs = timedRoute(run);
  if (!segs.length) throw new Error('atividade sem percurso');
  let size = null;
  for (const s of SIZES) {
    if (await canEncodeVideo('avc', { width: s[0], height: s[1], bitrate: s[2] })) { size = s; break; }
  }
  if (!size) throw new Error('aparelho sem codificador H.264');
  const [width, height, bitrate] = size;

  const plan = planVideo(segs, run);
  const tiles = await loadTiles(plan.tiles, signal, f => onProgress(f * 0.2));
  if (signal?.aborted) throw abortError();

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.scale(width / W, height / H);
  const draw = frameDrawer(ctx, { run, K, segs, plan, tiles, refCode, top: await topLayer(run, K) });

  const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target: new BufferTarget() });
  const source = new CanvasSource(canvas, { codec: 'avc', bitrate });
  output.addVideoTrack(source, { frameRate: FPS });
  await output.start();
  try {
    const frames = Math.round(END * FPS);
    for (let i = 0; i < frames; i++) {
      if (signal?.aborted) throw abortError();
      draw(i / FPS);
      await source.add(i / FPS, 1 / FPS);
      if (i % 5 === 0) {
        onProgress(0.2 + 0.8 * i / frames);
        // Devolve a vez à tela: sem isso o progresso e o botão Cancelar travam.
        await new Promise(resolve => setTimeout(resolve, 0));
      }
    }
    await output.finalize();
  } catch (err) {
    await output.cancel().catch(() => {});
    throw err;
  }
  onProgress(1);
  return new Blob([output.target.buffer], { type: 'video/mp4' });
}

export function shareRunVideo(run, blob, kind = 'run') {
  const K = KINDS[kind];
  trackFeature(K.event);
  return shareImageBlob(blob, K.file, K.shareTitle(), K.shareText(run, cardUrl(myRefCode())));
}
