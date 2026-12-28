import { formatDuration } from './utils';
import { trackFeature } from './tracking';
import { formatMinutes } from './monthlyRecap';
import { SHARE_CARD_URL, ambassadorLink } from './links';
import { myRefCode } from './myRef';
import { drawQr } from './qr';
import { currentSeason } from './season';
import { getMuscleGroupsForDay } from '../data/treinoData';
import { FRONT_MUSCLE_PATHS, BACK_MUSCLE_PATHS, BODY_VIEW_SIZE } from '../data/bodyMuscleMap';
import bodyAnatomyImg from '../assets/anatomia.jpg';

import { t, decimal, locale, tEx, tFoco, nDias } from './i18n';
// Desenha os cards de compartilhamento num canvas offscreen (mesmo padrão de canvas
// usado em lib/imageUtils.js para compressão de imagem) e retorna um Blob PNG pronto
// pra compartilhar ou baixar.
// 9:16 — mesma proporção do Status do WhatsApp e dos Stories do Instagram,
// pra imagem preencher a tela toda ao compartilhar em vez de sobrar borda.
const CARD_WIDTH = 1080;
const CARD_HEIGHT = 1920;
const PAD_X = 56;
const CONTENT_W = CARD_WIDTH - PAD_X * 2;

const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
const ORANGE = '#f97316';
const ORANGE_LIGHT = '#fb923c';
const SKY = '#38bdf8';
const EMERALD = '#34d399';
const VIOLET = '#a78bfa';
const PURPLE = '#a855f7';
const BLUE = '#3b82f6';
const PINK = '#ec4899';
const MUTED = 'rgba(255,255,255,0.62)';

// Tamanho real (em pixels) de cada metade de anatomia.jpg — diferente de
// BODY_VIEW_SIZE, que é só o espaço de coordenadas usado pelos paths de músculo.
const BODY_IMG_HALF_SIZE = { width: 350, height: 615 };

const MUSCLE_FILL = 'rgba(249,115,22,0.6)';
const MUSCLE_STROKE = 'rgba(251,146,60,0.95)';

function withAlpha(hex, alpha) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}

// Espaçamento entre letras (títulos em caixa alta): nem todo navegador tem.
function setTracking(ctx, px) {
  if ('letterSpacing' in ctx) ctx.letterSpacing = `${px}px`;
}

// ctx.roundRect() não existe no Firefox < 112 nem no Safari < 16, então o caminho
// arredondado é montado manualmente em vez de depender da API nativa.
function roundedRectPath(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawGlow(ctx, x, y, radius, color, alpha) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, radius);
  g.addColorStop(0, withAlpha(color, alpha));
  g.addColorStop(1, withAlpha(color, 0));
  ctx.fillStyle = g;
  ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
}

// Fundo escuro com brilhos de cor e uma textura diagonal discreta: dá
// profundidade sem competir com o conteúdo.
function drawBackground(ctx, w, h, accent = ORANGE) {
  const base = ctx.createLinearGradient(0, 0, 0, h);
  base.addColorStop(0, '#16161f');
  base.addColorStop(1, '#09090d');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, w, h);

  drawGlow(ctx, w * 0.95, 150, 760, accent, 0.34);
  drawGlow(ctx, w * 0.02, h * 0.58, 700, SKY, 0.10);
  drawGlow(ctx, w * 0.55, h + 40, 900, accent, 0.22);

  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.025)';
  ctx.lineWidth = 2;
  for (let x = -h; x < w; x += 46) {
    ctx.beginPath();
    ctx.moveTo(x, h);
    ctx.lineTo(x + h, 0);
    ctx.stroke();
  }
  ctx.restore();
}

// Cartão translúcido com borda fina (base de todos os blocos).
function drawPanel(ctx, x, y, w, h, radius = 32) {
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.35)';
  ctx.shadowBlur = 30;
  ctx.shadowOffsetY = 12;
  const g = ctx.createLinearGradient(x, y, x, y + h);
  g.addColorStop(0, 'rgba(255,255,255,0.10)');
  g.addColorStop(1, 'rgba(255,255,255,0.04)');
  ctx.fillStyle = g;
  roundedRectPath(ctx, x, y, w, h, radius);
  ctx.fill();
  ctx.restore();

  roundedRectPath(ctx, x, y, w, h, radius);
  ctx.strokeStyle = 'rgba(255,255,255,0.12)';
  ctx.lineWidth = 2;
  ctx.stroke();
}

// Reduz a fonte até o texto caber na largura.
function fitFont(ctx, text, maxW, startPx, weight, minPx = 28) {
  let px = startPx;
  ctx.font = `${weight} ${px}px ${FONT}`;
  while (px > minPx && ctx.measureText(text).width > maxW) {
    px -= 2;
    ctx.font = `${weight} ${px}px ${FONT}`;
  }
  return px;
}

// Quebra em até `maxLines` linhas, cortando com "…" se ainda passar.
function wrapLines(ctx, text, maxW, maxLines) {
  // "Peito / Ombro / Tríceps": quebra nos separadores, sem deixar a barra solta
  // no fim da linha.
  const parts = String(text).split(/\s*\/\s*/).filter(Boolean);
  const byGroup = parts.length > 1;
  const words = byGroup ? parts : String(text).split(/\s+/).filter(Boolean);
  const sep = byGroup ? ' / ' : ' ';
  const lines = [];
  let line = '';
  for (const word of words) {
    const test = line ? `${line}${sep}${word}` : word;
    if (ctx.measureText(test).width <= maxW || !line) line = test;
    else { lines.push(line); line = word; }
  }
  if (line) lines.push(line);
  if (lines.length <= maxLines) return lines;
  const kept = lines.slice(0, maxLines);
  let last = kept[maxLines - 1];
  while (last.length > 1 && ctx.measureText(`${last}…`).width > maxW) last = last.slice(0, -1);
  kept[maxLines - 1] = `${last}…`;
  return kept;
}

// opts (opcional): maxSize do valor, padX lateral e labelSize; o padrão é o dos cards de treino.
function drawStatBox(ctx, x, y, w, h, value, label, accent = ORANGE, opts = {}) {
  const { maxSize = 68, padX = 36, labelSize = 22 } = opts;
  drawPanel(ctx, x, y, w, h, 28);

  ctx.save();
  roundedRectPath(ctx, x, y, w, h, 28);
  ctx.clip();
  ctx.fillStyle = accent;
  ctx.fillRect(x, y, 8, h);
  ctx.restore();

  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffffff';
  fitFont(ctx, value, w - padX * 2, maxSize, 800, 34);
  ctx.fillText(value, x + padX, y + h / 2 + 8);

  ctx.font = `700 ${labelSize}px ${FONT}`;
  ctx.fillStyle = MUTED;
  setTracking(ctx, 2.5);
  ctx.fillText(String(label).toUpperCase(), x + padX, y + h / 2 + 8 + Math.round(maxSize * 0.65));
  setTracking(ctx, 0);
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

// Logo do app com cantos arredondados (o PNG tem fundo quadrado escuro).
async function drawLogo(ctx, x, y, size) {
  try {
    const icon = await loadImage(`${import.meta.env.BASE_URL}icon-192.png`);
    ctx.save();
    roundedRectPath(ctx, x, y, size, size, size * 0.24);
    ctx.clip();
    ctx.drawImage(icon, x, y, size, size);
    ctx.restore();
    return true;
  } catch {
    return false;
  }
}

// Recorta a metade (frente ou costas) de anatomia.jpg dentro de um box
// arredondado e pinta por cima os mesmos hotspots de músculo do BodyAvatar.
function drawBodyView(ctx, img, x, y, w, h, srcX, paths, activeGroups, label) {
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.4)';
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 10;
  ctx.fillStyle = '#e8e8e8';
  roundedRectPath(ctx, x, y, w, h, 22);
  ctx.fill();
  ctx.restore();

  ctx.save();
  roundedRectPath(ctx, x, y, w, h, 22);
  ctx.clip();
  ctx.drawImage(img, srcX, 0, BODY_IMG_HALF_SIZE.width, BODY_IMG_HALF_SIZE.height, x, y, w, h);

  ctx.translate(x, y);
  ctx.scale(w / BODY_VIEW_SIZE.width, h / BODY_VIEW_SIZE.height);
  ctx.lineWidth = 3;
  paths.forEach(p => {
    if (!activeGroups.has(p.muscle)) return;
    const path = new Path2D(p.d);
    ctx.fillStyle = MUSCLE_FILL;
    ctx.fill(path);
    ctx.strokeStyle = MUSCLE_STROKE;
    ctx.stroke(path);
  });
  ctx.restore();

  roundedRectPath(ctx, x, y, w, h, 22);
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.font = `700 22px ${FONT}`;
  ctx.fillStyle = MUTED;
  setTracking(ctx, 2.5);
  ctx.fillText(label.toUpperCase(), x + w / 2, y + h + 38);
  setTracking(ctx, 0);
}

// Link público que acompanha o card: a landing explica o app pra quem ainda
// não o conhece (a raiz do app abre direto no login).
const SHARE_URL_LABEL = 'eafit.com.br';

// Embaixador e influenciador compartilham com o próprio link (lib/myRef.js); os demais, com
// o link do card.
function cardUrl(refCode) {
  return refCode ? ambassadorLink(refCode, 'card') : SHARE_CARD_URL;
}

function shareText(url) {
  const SHARE_CARD_URL = url;
  const season = {
    carnaval: () => t('Treino de Carnaval concluído no EAFIT 🎭 Monte o seu: {SHARE_CARD_URL}', { SHARE_CARD_URL }),
    pascoa: () => t('Treino de Páscoa concluído no EAFIT 🐰 Monte o seu: {SHARE_CARD_URL}', { SHARE_CARD_URL }),
    namorados: () => t('Treino dos Namorados concluído no EAFIT 💕 Monte o seu: {SHARE_CARD_URL}', { SHARE_CARD_URL }),
    festa_junina: () => t('Treino do Arraiá concluído no EAFIT 🌽 Monte o seu: {SHARE_CARD_URL}', { SHARE_CARD_URL }),
    natal: () => t('Treino de Natal concluído no EAFIT 🎄 Monte o seu: {SHARE_CARD_URL}', { SHARE_CARD_URL }),
    ano_novo: () => t('Primeiro treino do ano concluído no EAFIT 🎆 Monte o seu: {SHARE_CARD_URL}', { SHARE_CARD_URL }),
    outubro_rosa: () => t('Treino do Outubro Rosa concluído no EAFIT 💗 Monte o seu: {SHARE_CARD_URL}', { SHARE_CARD_URL }),
    halloween: () => t('Treino das Bruxas concluído no EAFIT 🎃 Monte o seu: {SHARE_CARD_URL}', { SHARE_CARD_URL }),
    novembro_azul: () => t('Treino do Novembro Azul concluído no EAFIT 💙 Monte o seu: {SHARE_CARD_URL}', { SHARE_CARD_URL }),
  }[currentSeason()];
  return season ? season() : t('Treino concluído no EAFIT 💪 Monte o seu: {SHARE_CARD_URL}', { SHARE_CARD_URL });
}

// Temas de temporada (lib/season.js). Dia das Bruxas: cena desenhada (lua cheia
// com crateras e halo, galhos secos, teia, aranha no fio, morcegos e névoa), em
// vez de emojis. Só enfeite em volta e por trás; os números ficam onde estão.
const BAT_PATH = 'M32 10c-2 0-3 2-3 4-3-4-9-7-15-6 3 2 4 5 3 8-4-2-9-2-13 0 6 2 10 6 12 11 3-3 8-4 12-2 1-2 3-3 4-3s3 1 4 3c4-2 9-1 12 2 2-5 6-9 12-11-4-2-9-2-13 0-1-3 0-6 3-8-6-1-12 2-15 6 0-2-1-4-3-4z';

function drawBat(ctx, x, y, scale, alpha, tilt = 0) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(tilt);
  ctx.scale(scale, scale);
  ctx.translate(-32, -16);
  ctx.globalAlpha = alpha;
  ctx.fillStyle = '#07040d';
  ctx.strokeStyle = 'rgba(192,132,252,0.55)';
  ctx.lineWidth = 1.4;
  const path = new Path2D(BAT_PATH);
  ctx.fill(path);
  ctx.stroke(path);
  ctx.fillStyle = ORANGE;
  ctx.beginPath();
  ctx.arc(30.5, 15, 1, 0, Math.PI * 2);
  ctx.arc(33.5, 15, 1, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawMoon(ctx, cx, cy, r) {
  drawGlow(ctx, cx, cy, r * 3.4, '#fde68a', 0.16);
  drawGlow(ctx, cx, cy, r * 1.9, '#fde68a', 0.22);
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();
  const g = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.3, r * 0.1, cx, cy, r);
  g.addColorStop(0, '#fffbe6');
  g.addColorStop(0.6, '#fde9a8');
  g.addColorStop(1, '#e7c36b');
  ctx.fillStyle = g;
  ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
  // Crateras: manchas suaves mais escuras.
  [[-0.35, -0.2, 0.26], [0.3, 0.1, 0.2], [-0.05, 0.45, 0.17], [0.38, -0.42, 0.12], [-0.5, 0.3, 0.1]].forEach(([dx, dy, k]) => {
    const rg = ctx.createRadialGradient(cx + dx * r, cy + dy * r, 0, cx + dx * r, cy + dy * r, k * r);
    rg.addColorStop(0, 'rgba(160,120,40,0.38)');
    rg.addColorStop(1, 'rgba(160,120,40,0)');
    ctx.fillStyle = rg;
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
  });
  // Sombra no lado de baixo/direita, pra dar volume.
  const sh = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
  sh.addColorStop(0.55, 'rgba(18,12,26,0)');
  sh.addColorStop(1, 'rgba(18,12,26,0.45)');
  ctx.fillStyle = sh;
  ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
  ctx.restore();
}

// Galhos secos entrando pelo canto de cima, em silhueta.
function drawBranches(ctx, x, y, len, alpha) {
  ctx.save();
  ctx.translate(x, y);
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = '#05030a';
  ctx.lineCap = 'round';
  const branch = (bx, by, angle, l, w, depth) => {
    const ex = bx + Math.cos(angle) * l;
    const ey = by + Math.sin(angle) * l;
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.moveTo(bx, by);
    ctx.quadraticCurveTo((bx + ex) / 2 + Math.sin(angle) * l * 0.12, (by + ey) / 2 - Math.cos(angle) * l * 0.12, ex, ey);
    ctx.stroke();
    if (depth > 0) {
      branch(ex, ey, angle + 0.55, l * 0.66, w * 0.68, depth - 1);
      branch(ex, ey, angle - 0.45, l * 0.62, w * 0.66, depth - 1);
    }
  };
  branch(0, 0, 0.62, len, 16, 4);
  branch(0, 40, 0.18, len * 0.7, 11, 3);
  ctx.restore();
}

// Teia no canto: raios saindo do canto e arcos caídos entre eles.
function drawWeb(ctx, cx, cy, size, flipX, alpha) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(flipX ? -1 : 1, 1);
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = '#d8c7f5';
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  const rays = [0, 0.3, 0.62, 0.95, 1.27, 1.57];
  rays.forEach(a => {
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(a) * size, Math.sin(a) * size);
    ctx.stroke();
  });
  [0.26, 0.48, 0.72, 0.95].forEach(k => {
    ctx.beginPath();
    rays.forEach((a, i) => {
      const x = Math.cos(a) * size * k;
      const y = Math.sin(a) * size * k;
      if (i === 0) { ctx.moveTo(x, y); return; }
      const pa = rays[i - 1];
      const mx = Math.cos((a + pa) / 2) * size * k * 0.9;
      const my = Math.sin((a + pa) / 2) * size * k * 0.9;
      ctx.quadraticCurveTo(mx, my, x, y);
    });
    ctx.stroke();
  });
  ctx.restore();
}

function drawSpider(ctx, x, y, size) {
  ctx.save();
  ctx.strokeStyle = 'rgba(216,199,245,0.6)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x, 0);
  ctx.lineTo(x, y - size * 0.4);
  ctx.stroke();
  ctx.strokeStyle = '#05030a';
  ctx.lineWidth = 3.4;
  ctx.lineCap = 'round';
  [-1, 1].forEach(side => {
    [[-0.9, -0.5], [-1.1, 0], [-1, 0.45], [-0.6, 0.85]].forEach(([lx, ly]) => {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + side * size * 0.7, y + ly * size * 0.9 - size * 0.35, x + side * Math.abs(lx) * size, y + ly * size);
      ctx.stroke();
    });
  });
  ctx.fillStyle = '#07040d';
  ctx.beginPath();
  ctx.ellipse(x, y + size * 0.12, size * 0.34, size * 0.44, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(x, y - size * 0.3, size * 0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = ORANGE;
  ctx.beginPath();
  ctx.arc(x - size * 0.07, y - size * 0.32, size * 0.045, 0, Math.PI * 2);
  ctx.arc(x + size * 0.07, y - size * 0.32, size * 0.045, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

// Névoa baixa: faixas de brilho largas e achatadas.
function drawMist(ctx, y, h, alpha) {
  [[0.15, 0.55], [0.55, 0.45], [0.9, 0.5]].forEach(([fx, fw]) => {
    const cx = CARD_WIDTH * fx;
    const rad = CARD_WIDTH * fw;
    const g = ctx.createRadialGradient(cx, 0, 0, cx, 0, rad);
    g.addColorStop(0, `rgba(196,181,253,${alpha})`);
    g.addColorStop(1, 'rgba(196,181,253,0)');
    ctx.save();
    ctx.translate(0, y);
    ctx.scale(1, h / rad);
    ctx.fillStyle = g;
    ctx.fillRect(0, -rad, CARD_WIDTH, rad * 2);
    ctx.restore();
  });
}

function drawVignette(ctx, strength) {
  const g = ctx.createRadialGradient(CARD_WIDTH / 2, CARD_HEIGHT / 2, CARD_HEIGHT * 0.3, CARD_WIDTH / 2, CARD_HEIGHT / 2, CARD_HEIGHT * 0.78);
  g.addColorStop(0, 'rgba(8,3,16,0)');
  g.addColorStop(1, `rgba(8,3,16,${strength})`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);
}

function drawHalloween(ctx) {
  drawGlow(ctx, CARD_WIDTH * 0.08, 300, 640, PURPLE, 0.30);
  drawGlow(ctx, CARD_WIDTH * 0.9, CARD_HEIGHT * 0.72, 560, PURPLE, 0.14);
  drawVignette(ctx, 0.55);
  drawMoon(ctx, 868, 292, 116);
  drawBranches(ctx, -20, 20, 360, 0.9);
  drawWeb(ctx, CARD_WIDTH, 0, 330, true, 0.4);
  drawSpider(ctx, 690, 214, 38);
  drawBat(ctx, 760, 400, 1.1, 0.95, -0.15);
  drawBat(ctx, 560, 168, 0.8, 0.8, 0.2);
  drawBat(ctx, 985, 470, 0.7, 0.7, -0.3);
  drawMist(ctx, CARD_HEIGHT - 230, 190, 0.16);
}

// Cartão com foto da pessoa: só o clima por cima (névoa roxa nas bordas, teia,
// galhos e morcegos), sem tapar o rosto nem os números.
function drawHalloweenPhotoOverlay(ctx) {
  drawVignette(ctx, 0.5);
  drawGlow(ctx, CARD_WIDTH * 0.85, 240, 520, PURPLE, 0.22);
  drawBranches(ctx, -20, 10, 330, 0.85);
  drawWeb(ctx, CARD_WIDTH, 0, 300, true, 0.35);
  drawBat(ctx, 800, 330, 1, 0.9, -0.15);
  drawBat(ctx, 960, 440, 0.65, 0.75, -0.3);
  drawMist(ctx, CARD_HEIGHT - 260, 200, 0.14);
}

// Campanhas de saúde (Outubro Rosa, Novembro Azul): brilho na cor da campanha
// e o laço no topo, desenhado (o emoji 🎗️ sai amarelo na maioria dos aparelhos).
function drawRibbonTheme(ctx, glow, ribbon, ribbonLight) {
  drawGlow(ctx, CARD_WIDTH * 0.08, 300, 640, glow, 0.30);
  drawGlow(ctx, CARD_WIDTH * 0.9, CARD_HEIGHT * 0.72, 560, glow, 0.14);
  ctx.save();
  ctx.translate(CARD_WIDTH - PAD_X - 100, 196);
  ctx.scale(1.9, 1.9);
  ctx.lineWidth = 9;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = ribbon;
  ctx.stroke(new Path2D('M22 58 38 30c5-9 3-22-6-22s-11 13-6 22l16 28'));
  ctx.strokeStyle = ribbonLight;
  ctx.stroke(new Path2D('M38 30c5-9 3-22-6-22'));
  ctx.restore();
}

// Outros temas: brilho na cor do tema e o emoji grande no topo, no lugar da
// abóbora.
function drawEmojiTheme(ctx, glow, emoji) {
  drawGlow(ctx, CARD_WIDTH * 0.08, 300, 640, glow, 0.28);
  drawGlow(ctx, CARD_WIDTH * 0.9, CARD_HEIGHT * 0.72, 560, glow, 0.14);
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `110px ${FONT}`;
  ctx.fillText(emoji, CARD_WIDTH - PAD_X - 60, 262);
  ctx.restore();
}

const SEASON_CARD = {
  carnaval: { draw: ctx => drawEmojiTheme(ctx, '#22d3ee', '🎭'), label: () => t('TREINO DE CARNAVAL CONCLUÍDO') },
  pascoa: { draw: ctx => drawEmojiTheme(ctx, '#a78bfa', '🐰'), label: () => t('TREINO DE PÁSCOA CONCLUÍDO') },
  namorados: { draw: ctx => drawEmojiTheme(ctx, '#f43f5e', '💕'), label: () => t('TREINO DOS NAMORADOS CONCLUÍDO') },
  festa_junina: { draw: ctx => drawEmojiTheme(ctx, '#f59e0b', '🌽'), label: () => t('TREINO DO ARRAIÁ CONCLUÍDO') },
  outubro_rosa: { draw: ctx => drawRibbonTheme(ctx, PINK, '#db2777', '#f9a8d4'), label: () => t('TREINO ROSA CONCLUÍDO') },
  halloween: { draw: drawHalloween, label: () => t('TREINO DAS BRUXAS CONCLUÍDO') },
  novembro_azul: { draw: ctx => drawRibbonTheme(ctx, BLUE, '#2563eb', '#60a5fa'), label: () => t('TREINO AZUL CONCLUÍDO') },
  natal: { draw: ctx => drawEmojiTheme(ctx, '#ef4444', '🎄'), label: () => t('TREINO DE NATAL CONCLUÍDO') },
  ano_novo: { draw: ctx => drawEmojiTheme(ctx, '#eab308', '🎆'), label: () => t('PRIMEIRO TREINO DO ANO') },
};

// Barra de marca no topo: logo + nome à esquerda, data à direita.
async function drawTopBar(ctx, y, dateLabel) {
  const size = 84;
  const hasLogo = await drawLogo(ctx, PAD_X, y, size);
  const textX = PAD_X + (hasLogo ? size + 22 : 0);

  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffffff';
  ctx.font = `900 46px ${FONT}`;
  setTracking(ctx, 2);
  ctx.fillText('EAFIT', textX, y + 40);
  ctx.font = `600 24px ${FONT}`;
  ctx.fillStyle = MUTED;
  setTracking(ctx, 0);
  ctx.fillText(t('Treino & evolução'), textX, y + 74);

  if (dateLabel) {
    ctx.textAlign = 'right';
    ctx.font = `700 26px ${FONT}`;
    ctx.fillStyle = MUTED;
    setTracking(ctx, 2);
    ctx.fillText(dateLabel.toUpperCase(), CARD_WIDTH - PAD_X, y + 52);
    setTracking(ctx, 0);
  }
}

// QR num quadro branco (a margem clara em volta é parte do código).
function drawQrPanel(ctx, url, x, y, size) {
  ctx.save();
  roundedRectPath(ctx, x, y, size, size, 22);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.restore();
  const pad = Math.round(size * 0.09);
  drawQr(ctx, url, x + pad, y + pad, size - pad * 2, '#09090d');
}

// Rodapé: o card circula como imagem solta (status, stories, download), então
// o endereço do app precisa estar NA imagem (a logo fica só no topo). Com `qrUrl` (link do
// embaixador ou influenciador) o texto vai para a esquerda e o QR fica à direita.
async function drawFooter(ctx, y, cta, qrUrl = '') {
  if (qrUrl) {
    await drawQrFooter(ctx, y, cta, qrUrl);
    return;
  }
  const lineG = ctx.createLinearGradient(PAD_X, 0, CARD_WIDTH - PAD_X, 0);
  lineG.addColorStop(0, withAlpha(ORANGE, 0));
  lineG.addColorStop(0.5, withAlpha(ORANGE, 0.8));
  lineG.addColorStop(1, withAlpha(ORANGE, 0));
  ctx.fillStyle = lineG;
  ctx.fillRect(PAD_X, y, CONTENT_W, 3);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = `800 34px ${FONT}`;
  ctx.fillText(cta, CARD_WIDTH / 2, y + 70);

  ctx.fillStyle = ORANGE_LIGHT;
  ctx.font = `600 28px ${FONT}`;
  ctx.fillText(SHARE_URL_LABEL, CARD_WIDTH / 2, y + 122);
}

async function drawQrFooter(ctx, y, cta, qrUrl) {
  const lineG = ctx.createLinearGradient(PAD_X, 0, CARD_WIDTH - PAD_X, 0);
  lineG.addColorStop(0, withAlpha(ORANGE, 0));
  lineG.addColorStop(0.5, withAlpha(ORANGE, 0.8));
  lineG.addColorStop(1, withAlpha(ORANGE, 0));
  ctx.fillStyle = lineG;
  ctx.fillRect(PAD_X, y, CONTENT_W, 3);

  const qrSize = 176;
  const qrX = CARD_WIDTH - PAD_X - qrSize;
  drawQrPanel(ctx, qrUrl, qrX, y + 24, qrSize);

  const textW = qrX - PAD_X - 32;
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffffff';
  fitFont(ctx, cta, textW, 34, 800);
  ctx.fillText(cta, PAD_X, y + 70);

  ctx.fillStyle = ORANGE_LIGHT;
  fitFont(ctx, t('Aponte a câmera para o QR'), textW, 28, 600, 18);
  ctx.fillText(t('Aponte a câmera para o QR'), PAD_X, y + 122);
}

function formatCardDate(date = new Date()) {
  return date.toLocaleDateString(locale, { weekday: 'short', day: 'numeric', month: 'short' }).replace(/\./g, '');
}

// ---- Peças dos stories de fim de atividade (treino, corrida e caminhada) ----
// Imagem cheia, um destaque grande e os números soltos embaixo, sem caixas. Cada
// módulo tem a sua cor; a marca EAFIT é a mesma nos três.
const STORY_THEMES = {
  gym: { suffix: '', accent: '#fb923c', deep: '#f97316', base: '#140c07' },
  run: { suffix: 'Run', accent: '#38bdf8', deep: '#0284c7', base: '#06101a' },
  walk: { suffix: 'Walk', accent: '#34d399', deep: '#059669', base: '#06140f' },
  // O Bike usa o laranja do app, como as telas dele.
  bike: { suffix: 'Bike', accent: '#fb923c', deep: '#f97316', base: '#140c07' },
};

function drawStoryBackground(ctx, w, h, theme) {
  const base = ctx.createLinearGradient(0, 0, 0, h);
  base.addColorStop(0, theme.base);
  base.addColorStop(1, '#07080b');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, w, h);
  drawGlow(ctx, w * 0.95, h * 0.04, w * 0.95, theme.deep, 0.42);
  drawGlow(ctx, w * 0.02, h * 0.55, w * 0.8, theme.deep, 0.16);
  drawGlow(ctx, w * 0.6, h + 40, w * 0.9, theme.deep, 0.22);
}

// Escurece o topo (marca e data) e, de `from` para baixo, a área dos textos.
function drawStoryScrim(ctx, w, h, from) {
  const top = ctx.createLinearGradient(0, 0, 0, 300);
  top.addColorStop(0, 'rgba(5,6,9,0.78)');
  top.addColorStop(1, 'rgba(5,6,9,0)');
  ctx.fillStyle = top;
  ctx.fillRect(0, 0, w, 300);
  const bottom = ctx.createLinearGradient(0, from, 0, h);
  bottom.addColorStop(0, 'rgba(5,6,9,0)');
  bottom.addColorStop(0.38, 'rgba(5,6,9,0.78)');
  bottom.addColorStop(1, 'rgba(5,6,9,0.96)');
  ctx.fillStyle = bottom;
  ctx.fillRect(0, from, w, h - from);
}

// Marca à esquerda, data (e linhas extras, como o clima) à direita.
async function drawStoryTop(ctx, theme, dateLabel, { label = '', lines = [], y = 70, size = 80 } = {}) {
  const hasLogo = await drawLogo(ctx, PAD_X, y, size);
  const tx = PAD_X + (hasLogo ? size + 20 : 0);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffffff';
  ctx.font = `900 ${Math.round(size * 0.55)}px ${FONT}`;
  setTracking(ctx, 2);
  const nameY = y + size * (label ? 0.48 : 0.7);
  ctx.fillText('EAFIT', tx, nameY);
  if (theme.suffix) {
    const brandW = ctx.measureText('EAFIT').width;
    ctx.fillStyle = theme.accent;
    ctx.fillText(` · ${theme.suffix}`, tx + brandW, nameY);
  }
  setTracking(ctx, 0);
  if (label) {
    ctx.font = `600 24px ${FONT}`;
    ctx.fillStyle = MUTED;
    ctx.fillText(label, tx, y + size * 0.88);
  }
  ctx.textAlign = 'right';
  if (dateLabel) {
    ctx.font = `700 26px ${FONT}`;
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    setTracking(ctx, 2);
    ctx.fillText(dateLabel.toUpperCase(), CARD_WIDTH - PAD_X, y + size * 0.48);
    setTracking(ctx, 0);
  }
  lines.filter(Boolean).forEach((line, i) => {
    ctx.font = `${i ? 600 : 700} ${i ? 24 : 28}px ${FONT}`;
    ctx.fillStyle = i ? MUTED : '#ffffff';
    ctx.fillText(line, CARD_WIDTH - PAD_X, y + size * 0.48 + 38 + i * 32);
  });
}

function drawStoryKicker(ctx, theme, text, y, size = 30) {
  ctx.textAlign = 'left';
  ctx.fillStyle = theme.accent;
  ctx.fillRect(PAD_X, y - size * 0.72, 46, size * 0.72);
  fitFont(ctx, text, CONTENT_W - 66, size, 800, 20);
  setTracking(ctx, 4);
  ctx.fillText(text, PAD_X + 66, y);
  setTracking(ctx, 0);
}

// O número grande do story, com a unidade ao lado.
function drawStoryHero(ctx, theme, value, unit, y, size = 300) {
  const unitSize = Math.round(size * 0.22);
  ctx.font = `800 ${unitSize}px ${FONT}`;
  const unitW = unit ? ctx.measureText(unit).width + 26 : 0;
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffffff';
  fitFont(ctx, value, CONTENT_W - unitW, size, 900, 90);
  setTracking(ctx, -4);
  ctx.fillText(value, PAD_X - 6, y);
  const w = ctx.measureText(value).width;
  setTracking(ctx, 0);
  if (unit) {
    ctx.font = `800 ${unitSize}px ${FONT}`;
    ctx.fillStyle = theme.accent;
    ctx.fillText(unit, PAD_X + w + 20, y);
  }
}

// Números em colunas, separados por um fio. `stats`: [[valor, rótulo], ...].
function drawStoryStats(ctx, theme, stats, y, { size = 70, labelSize = 23 } = {}) {
  if (!stats.length) return;
  const colW = CONTENT_W / stats.length;
  stats.forEach(([value, label], i) => {
    const x = PAD_X + colW * i + (i ? 28 : 0);
    if (i) {
      ctx.fillStyle = 'rgba(255,255,255,0.16)';
      ctx.fillRect(PAD_X + colW * i, y + 10, 2, size + labelSize + 16);
    }
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffffff';
    fitFont(ctx, value, colW - 44, size, 900, 30);
    ctx.fillText(value, x, y + size);
    ctx.fillStyle = theme.accent;
    fitFont(ctx, String(label).toUpperCase(), colW - 44, labelSize, 700, 15);
    setTracking(ctx, 2);
    ctx.fillText(String(label).toUpperCase(), x, y + size + labelSize + 22);
    setTracking(ctx, 0);
  });
}

// Selos cheios na cor do módulo (recorde, maior carga, sequência). Devolve a altura usada.
function drawStoryPills(ctx, theme, items, y) {
  let top = y;
  ctx.textAlign = 'left';
  for (const text of items) {
    fitFont(ctx, text, CONTENT_W - 56, 30, 800, 20);
    const w = Math.min(CONTENT_W, ctx.measureText(text).width + 56);
    roundedRectPath(ctx, PAD_X, top, w, 58, 29);
    ctx.fillStyle = withAlpha(theme.deep, 0.92);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.fillText(text, PAD_X + 28, top + 40);
    top += 70;
  }
  return top - y;
}

// Rodapé: convite e endereço (a logo fica só no topo); com `qrUrl`, o QR à direita.
async function drawStoryFooter(ctx, theme, cta, qrUrl = '') {
  const y = CARD_HEIGHT - 136;
  let right = CARD_WIDTH - PAD_X;
  if (qrUrl) {
    const qrSize = 156;
    drawQrPanel(ctx, qrUrl, right - qrSize, CARD_HEIGHT - 200, qrSize);
    right -= qrSize + 28;
  }
  const tx = PAD_X;
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffffff';
  fitFont(ctx, cta, right - tx, 32, 800, 20);
  ctx.fillText(cta, tx, y + 32);
  ctx.fillStyle = theme.accent;
  const sub = qrUrl ? t('Aponte a câmera para o QR') : SHARE_URL_LABEL;
  fitFont(ctx, sub, right - tx, 25, 600, 18);
  ctx.fillText(sub, tx, y + 66);
}

function drawStoryTitle(ctx, text, y, size = 66) {
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffffff';
  fitFont(ctx, text, CONTENT_W, size, 900, 38);
  ctx.fillText(text, PAD_X, y);
}

// O que dá orgulho no treino, do mais forte ao mais comum: recordes batidos, a
// maior carga do dia e a sequência de dias.
export function workoutHighlights(summary, max = 3) {
  const { exercises = [], records = [], streak = 0 } = summary;
  const out = [];
  if (records.length === 1) out.push(t('🏆 Recorde: {nome}', { nome: tEx(records[0]) }));
  else if (records.length > 1) out.push(t('🏆 {n} recordes batidos', { n: records.length }));
  let top = null;
  for (const ex of exercises) {
    if (ex.cardio || ex.timed) continue;
    for (const set of ex.sets || []) {
      const kg = Number(set.carga);
      if (set.done && kg > 0 && (!top || kg > top.kg)) top = { kg, nome: ex.nome };
    }
  }
  if (top) out.push(t('💪 {nome}: {kg} kg', { nome: tEx(top.nome), kg: top.kg.toLocaleString(locale) }));
  if (streak >= 2) out.push(t('🔥 {n} dias seguidos', { n: streak }));
  return out.slice(0, max);
}

const workoutTitle = day => String(tFoco(day?.foco) || t(day?.dia) || t('Treino')).toUpperCase();

// Diminui a fonte até o foco caber em 2 linhas; só abaixo do mínimo ele é abreviado.
function fitTitleLines(ctx, title, startPx) {
  let px = startPx;
  for (;;) {
    ctx.font = `900 ${px}px ${FONT}`;
    const full = wrapLines(ctx, title, CONTENT_W, 12);
    if (full.length <= 2 || px <= 52) return { px, lines: full.length <= 2 ? full : wrapLines(ctx, title, CONTENT_W, 2) };
    px -= 4;
  }
}

function drawBodyHero(ctx, img, day, top, bottom) {
  const activeGroups = day ? getMuscleGroupsForDay(day) : new Set();
  const gap = 28;
  const ratio = BODY_VIEW_SIZE.width / BODY_VIEW_SIZE.height;
  const labelH = 56;
  let h = bottom - top - labelH;
  let w = h * ratio;
  if (w * 2 + gap > CONTENT_W) { w = (CONTENT_W - gap) / 2; h = w / ratio; }
  const x = (CARD_WIDTH - w * 2 - gap) / 2;
  const y = top + (bottom - top - labelH - h) / 2;
  drawBodyView(ctx, img, x, y, w, h, 0, FRONT_MUSCLE_PATHS, activeGroups, t('Frente'));
  drawBodyView(ctx, img, x + w + gap, y, w, h, BODY_IMG_HALF_SIZE.width, BACK_MUSCLE_PATHS, activeGroups, t('Costas'));
}

export async function renderWorkoutSummaryCard(summary, refCode = myRefCode()) {
  const { day, durationMs, volume, weekDone, weekTotal, exercises = [], totalSetsDone, totalPlannedSets, kcal } = summary;
  const theme = STORY_THEMES.gym;

  const canvas = document.createElement('canvas');
  canvas.width = CARD_WIDTH;
  canvas.height = CARD_HEIGHT;
  const ctx = canvas.getContext('2d');

  const seasonCard = SEASON_CARD[currentSeason()];
  drawStoryBackground(ctx, CARD_WIDTH, CARD_HEIGHT, theme);
  seasonCard?.draw(ctx);
  await drawStoryTop(ctx, theme, formatCardDate(), { label: t('Treino & evolução') });

  // De baixo para cima: números, selos, título. O boneco fica com o espaço que sobra.
  const statsY = CARD_HEIGHT - 450;
  const stats = [
    [formatDuration(durationMs), t('duração')],
    [`${(volume || 0).toLocaleString(locale)} kg`, t('volume')],
    [`${totalSetsDone}/${totalPlannedSets}`, t('séries')],
    kcal ? [`~${kcal}`, t('kcal')] : [String(exercises.length), t('exercícios')],
  ];
  drawStoryStats(ctx, theme, stats, statsY, { size: 56, labelSize: 21 });

  if (weekTotal > 0) {
    const reached = weekDone >= weekTotal;
    const barY = CARD_HEIGHT - 250;
    ctx.textAlign = 'left';
    ctx.font = `700 26px ${FONT}`;
    ctx.fillStyle = MUTED;
    ctx.fillText(t('{weekDone} de {weekTotal} treinos', { weekDone, weekTotal }), PAD_X, barY - 18);
    ctx.textAlign = 'right';
    ctx.fillStyle = reached ? EMERALD : MUTED;
    ctx.fillText(reached ? t('Meta batida!') : t('META DA SEMANA'), CARD_WIDTH - PAD_X, barY - 18);
    const gap = 10;
    const n = Math.min(weekTotal, 7);
    const segW = (CONTENT_W - gap * (n - 1)) / n;
    for (let i = 0; i < n; i++) {
      roundedRectPath(ctx, PAD_X + i * (segW + gap), barY, segW, 14, 7);
      ctx.fillStyle = i < weekDone ? (reached ? EMERALD : theme.deep) : 'rgba(255,255,255,0.14)';
      ctx.fill();
    }
  }

  const pills = workoutHighlights(summary);
  const pillsY = statsY - 24 - pills.length * 70;
  drawStoryPills(ctx, theme, pills, pillsY);

  const { px, lines } = fitTitleLines(ctx, workoutTitle(day), 96);
  const lineH = px * 1.02;
  const lastLine = pillsY - (pills.length ? 30 : 46);
  const firstLine = lastLine - (lines.length - 1) * lineH;
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffffff';
  ctx.font = `900 ${px}px ${FONT}`;
  lines.forEach((line, i) => ctx.fillText(line, PAD_X, firstLine + i * lineH));
  const kickerY = firstLine - px * 0.95;
  drawStoryKicker(ctx, theme, seasonCard ? seasonCard.label() : t('TREINO CONCLUÍDO'), kickerY);

  // Sem a figura (falha de rede/cache) o card sai sem ela, sem quebrar.
  const img = await loadImage(bodyAnatomyImg).catch(() => null);
  // Com tema de temporada o boneco desce, para não tapar o enfeite do topo.
  const bodyTop = !seasonCard ? 190 : currentSeason() === 'halloween' ? 410 : 335;
  if (img) drawBodyHero(ctx, img, day, bodyTop, kickerY - 56);

  await drawStoryFooter(ctx, theme, t('Monte o seu treino'), refCode ? cardUrl(refCode) : '');

  return new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
}

// Retângulo de origem/destino pra desenhar uma foto preenchendo a caixa toda
// (como object-fit: cover), centralizada e sem esticar.
export function coverRect(imgW, imgH, boxW, boxH) {
  const scale = Math.max(boxW / imgW, boxH / imgH);
  const w = imgW * scale;
  const h = imgH * scale;
  return { x: (boxW - w) / 2, y: (boxH - h) / 2, w, h };
}

export const PHOTO_STATS = ['duracao', 'carga', 'series', 'exercicios', 'calorias'];

// Cartão 9:16 com a foto da pessoa de fundo e os dados do treino por cima
// (marca no topo, foco do treino e números embaixo), no estilo dos apps de
// academia. `show` escolhe quais números aparecem; `img` é uma imagem já carregada.
export async function renderWorkoutPhotoCard(summary, img, show = {}) {
  const { day, durationMs, volume, exercises = [], totalSetsDone, totalPlannedSets, kcal } = summary;
  const on = k => show[k] !== false;

  const canvas = document.createElement('canvas');
  canvas.width = CARD_WIDTH;
  canvas.height = CARD_HEIGHT;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#09090d';
  ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);
  const r = coverRect(img.naturalWidth || img.width, img.naturalHeight || img.height, CARD_WIDTH, CARD_HEIGHT);
  ctx.drawImage(img, r.x, r.y, r.w, r.h);

  const top = ctx.createLinearGradient(0, 0, 0, 340);
  top.addColorStop(0, 'rgba(0,0,0,0.65)');
  top.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = top;
  ctx.fillRect(0, 0, CARD_WIDTH, 340);
  if (currentSeason() === 'halloween') drawHalloweenPhotoOverlay(ctx);
  await drawTopBar(ctx, 70, formatCardDate());

  const stats = [
    on('duracao') && [formatDuration(durationMs), t('duração')],
    on('carga') && [`${(volume || 0).toLocaleString(locale)} kg`, t('volume')],
    on('series') && [`${totalSetsDone}/${totalPlannedSets}`, t('séries concluídas')],
    on('exercicios') && [String(exercises.length), t('exercícios')],
    kcal && on('calorias') && [`~${kcal}`, t('kcal')],
  ].filter(Boolean);

  const rowH = 150;
  const rows = Math.ceil(stats.length / 2);
  const gridTop = CARD_HEIGHT - 150 - rows * rowH;
  const pills = workoutHighlights(summary, 2);

  const shadeTop = Math.max(CARD_HEIGHT * 0.38, gridTop - 400 - pills.length * 70);
  const bottom = ctx.createLinearGradient(0, shadeTop, 0, CARD_HEIGHT);
  bottom.addColorStop(0, 'rgba(0,0,0,0)');
  bottom.addColorStop(0.55, 'rgba(0,0,0,0.7)');
  bottom.addColorStop(1, 'rgba(0,0,0,0.9)');
  ctx.fillStyle = bottom;
  ctx.fillRect(0, shadeTop, CARD_WIDTH, CARD_HEIGHT - shadeTop);

  ctx.textAlign = 'left';
  ctx.shadowColor = 'rgba(0,0,0,0.6)';
  ctx.shadowBlur = 18;
  const { px: titlePx, lines } = fitTitleLines(ctx, workoutTitle(day), 92);
  const lineH = titlePx * 1.04;
  if (pills.length) {
    ctx.shadowBlur = 0;
    drawStoryPills(ctx, STORY_THEMES.gym, pills, gridTop - 20 - pills.length * 70);
    ctx.shadowBlur = 18;
  }
  ctx.font = `900 ${titlePx}px ${FONT}`;
  const titleBottom = gridTop - 36 - (pills.length ? pills.length * 70 + 10 : 0);
  const titleTop = titleBottom - (lines.length - 1) * lineH;
  ctx.fillStyle = '#ffffff';
  lines.forEach((line, i) => ctx.fillText(line, PAD_X, titleTop + i * lineH));
  ctx.font = `700 30px ${FONT}`;
  ctx.fillStyle = ORANGE_LIGHT;
  setTracking(ctx, 4);
  ctx.fillText(t('TREINO CONCLUÍDO'), PAD_X, titleTop - titlePx - 14);
  setTracking(ctx, 0);

  const colW = CONTENT_W / 2;
  stats.forEach(([value, label], i) => {
    const x = PAD_X + (i % 2) * colW;
    const y = gridTop + Math.floor(i / 2) * rowH;
    ctx.fillStyle = '#ffffff';
    fitFont(ctx, value, colW - 24, 78, 900, 36);
    ctx.fillText(value, x, y + 70);
    ctx.font = `700 24px ${FONT}`;
    ctx.fillStyle = MUTED;
    setTracking(ctx, 2.5);
    ctx.fillText(String(label).toUpperCase(), x, y + 110);
    setTracking(ctx, 0);
  });
  ctx.shadowBlur = 0;

  ctx.fillStyle = ORANGE_LIGHT;
  ctx.font = `600 26px ${FONT}`;
  ctx.fillText(SHARE_URL_LABEL, PAD_X, CARD_HEIGHT - 66);

  return new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.92));
}

// Compartilha a imagem pelo share nativo (quando suporta arquivos) ou baixa.
async function shareImageBlob(blob, filename, title, text) {
  if (!blob) throw new Error(t('Não foi possível gerar a imagem.'));

  const file = new File([blob], filename, { type: blob.type || 'image/png' });

  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    // Link vai no texto (não em `url`): vários apps descartam `url` quando há
    // arquivo junto, e outros duplicariam o link.
    try {
      await navigator.share({ files: [file], title, text });
      return 'shared';
    } catch (err) {
      // Cancelou a folha de compartilhar: não baixa nada. Outros erros
      // (NotAllowedError por gesto expirado, app de destino recusando o
      // arquivo) caem no download, pra a pessoa não ficar sem a imagem.
      if (err?.name === 'AbortError') throw err;
      console.warn('navigator.share:', err);
    }
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  return 'downloaded';
}

// Compartilha o cartão com a foto da pessoa (renderWorkoutPhotoCard).
export async function shareWorkoutPhoto(blob) {
  trackFeature('share_photo_card');
  return shareImageBlob(blob, 'meu-treino.jpg', t('Meu treino'), shareText(cardUrl(myRefCode())));
}

// `prepared`: Blob (ou promessa dele) gerado antes do toque. O share nativo
// exige o gesto do usuário ainda ativo; desenhar o card depois do toque
// (imagens + PNG de ~2,5 MB) estoura esse prazo no celular e o share falha.
// O card preparado foi desenhado com o código do momento (myRefCode).
export async function shareWorkoutSummary(summary, prepared) {
  trackFeature('share_card');
  const refCode = myRefCode();
  const blob = (await prepared) || await renderWorkoutSummaryCard(summary, refCode);
  return shareImageBlob(blob, 'meu-treino.png', t('Meu treino'), shareText(cardUrl(refCode)));
}

// Cartão 9:16 da retrospectiva do mês (mesmo visual/marca do resumo do treino).
// `recap` vem de buildMonthlyRecap.
export async function renderMonthlyRecapCard(recap, refCode = myRefCode()) {
  const canvas = document.createElement('canvas');
  canvas.width = CARD_WIDTH;
  canvas.height = CARD_HEIGHT;
  const ctx = canvas.getContext('2d');

  drawBackground(ctx, CARD_WIDTH, CARD_HEIGHT);
  await drawTopBar(ctx, 70, '');

  ctx.textAlign = 'left';
  ctx.fillStyle = ORANGE_LIGHT;
  ctx.font = `800 30px ${FONT}`;
  setTracking(ctx, 4);
  ctx.fillText(recap.yearly ? t('MEU ANO NO EAFIT') : t('MEU MÊS NO EAFIT'), PAD_X, 250);
  setTracking(ctx, 0);

  ctx.fillStyle = '#ffffff';
  fitFont(ctx, String(recap.label).toUpperCase(), CONTENT_W, 100, 900, 56);
  ctx.fillText(String(recap.label).toUpperCase(), PAD_X, 360);

  const statsGap = 22;
  const boxH = 250;
  const boxW = (CONTENT_W - statsGap) / 2;
  const stats = [
    [String(recap.treinos), recap.treinos === 1 ? t('treino') : t('treinos'), ORANGE],
    [formatMinutes(recap.minutes), t('de treino'), SKY],
    [`${recap.volume.toLocaleString(locale)} kg`, t('volume total'), EMERALD],
    [String(recap.prCount), t('recordes batidos'), VIOLET],
    [recap.bestStreak ? nDias(recap.bestStreak) : '—', t('melhor sequência'), ORANGE],
    [recap.favWeekday || '—', t('dia favorito'), SKY],
  ];
  let y = 430;
  stats.forEach(([value, label, accent], i) => {
    const x = PAD_X + (i % 2) * (boxW + statsGap);
    drawStatBox(ctx, x, y, boxW, boxH, value, label, accent);
    if (i % 2 === 1) y += boxH + statsGap;
  });

  if (recap.deltaPct !== null) {
    // Comparação com o mês anterior em destaque: verde se subiu, laranja se caiu.
    const up = recap.deltaPct > 0;
    const down = recap.deltaPct < 0;
    const color = up ? EMERALD : down ? ORANGE : SKY;
    const panelH = 150;
    drawPanel(ctx, PAD_X, y + 6, CONTENT_W, panelH);

    ctx.textAlign = 'left';
    ctx.fillStyle = color;
    ctx.font = `900 76px ${FONT}`;
    const pctText = `${up ? '+' : down ? '-' : ''}${Math.abs(recap.deltaPct)}%`;
    ctx.fillText(pctText, PAD_X + 44, y + 6 + panelH / 2 + 26);
    const pctW = ctx.measureText(pctText).width;

    ctx.fillStyle = '#ffffff';
    ctx.font = `700 34px ${FONT}`;
    ctx.fillText(t('de treinos'), PAD_X + 44 + pctW + 32, y + 6 + panelH / 2 - 2);
    ctx.fillStyle = MUTED;
    ctx.font = `600 28px ${FONT}`;
    ctx.fillText(recap.deltaPartial ? t('vs. mesmo período do mês anterior') : t('em relação ao mês anterior'), PAD_X + 44 + pctW + 32, y + 6 + panelH / 2 + 38);
  }

  await drawFooter(ctx, CARD_HEIGHT - 214, t('Monte o seu treino'), refCode ? cardUrl(refCode) : '');

  return new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
}

export async function shareMonthlyRecap(recap) {
  trackFeature('share_card');
  const refCode = myRefCode();
  const blob = await renderMonthlyRecapCard(recap, refCode);
  const link = { SHARE_CARD_URL: cardUrl(refCode) };
  return recap.yearly
    ? shareImageBlob(blob, 'meu-ano-eafit.png', t('Meu ano no EAFIT'), t('Meu ano no EAFIT 💪 Monte o seu: {SHARE_CARD_URL}', link))
    : shareImageBlob(blob, 'meu-mes-eafit.png', t('Meu mês no EAFIT'), t('Meu mês no EAFIT 💪 Monte o seu: {SHARE_CARD_URL}', link));
}

const signedNum = v => `${v > 0 ? '+' : ''}${decimal(v)}`;
const plainNum = v => decimal(v);
const deltaColor = diff => (diff < 0 ? EMERALD : diff > 0 ? ORANGE_LIGHT : MUTED);

// Cartão 9:16 do antes e depois: as duas fotos lado a lado, o tempo entre elas
// e a variação de peso e medidas. `comparison` vem de buildComparison;
// `before`/`after` são { img, dateLabel } com a imagem já carregada.
export async function renderBeforeAfterCard(comparison, before, after, refCode = myRefCode()) {
  const canvas = document.createElement('canvas');
  canvas.width = CARD_WIDTH;
  canvas.height = CARD_HEIGHT;
  const ctx = canvas.getContext('2d');

  drawBackground(ctx, CARD_WIDTH, CARD_HEIGHT);
  await drawTopBar(ctx, 70, '');

  ctx.textAlign = 'left';
  ctx.fillStyle = ORANGE_LIGHT;
  ctx.font = `800 30px ${FONT}`;
  setTracking(ctx, 4);
  ctx.fillText(t('ANTES E DEPOIS'), PAD_X, 250);
  setTracking(ctx, 0);

  const gap = 24;
  const photoW = (CONTENT_W - gap) / 2;
  const photoH = Math.round(photoW * 4 / 3);
  const photoY = 290;
  [[before, PAD_X, t('Antes')], [after, PAD_X + photoW + gap, t('Depois')]].forEach(([side, x, label]) => {
    ctx.save();
    roundedRectPath(ctx, x, photoY, photoW, photoH, 28);
    ctx.clip();
    const r = coverRect(side.img.naturalWidth || side.img.width, side.img.naturalHeight || side.img.height, photoW, photoH);
    ctx.drawImage(side.img, x + r.x, photoY + r.y, r.w, r.h);
    ctx.restore();
    roundedRectPath(ctx, x, photoY, photoW, photoH, 28);
    ctx.strokeStyle = 'rgba(255,255,255,0.3)';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = `800 34px ${FONT}`;
    setTracking(ctx, 3);
    ctx.fillText(label.toUpperCase(), x + photoW / 2, photoY + photoH + 52);
    setTracking(ctx, 0);
    ctx.fillStyle = MUTED;
    ctx.font = `600 26px ${FONT}`;
    ctx.fillText(side.dateLabel, x + photoW / 2, photoY + photoH + 90);
  });

  const rows = [];
  if (comparison.weight) {
    const w = comparison.weight;
    rows.push([t('Peso'), `${plainNum(w.before)} → ${plainNum(w.after)} kg`, signedNum(w.diff), w.diff]);
  }
  comparison.measures.forEach(m => rows.push([m.label, `${plainNum(m.before)} → ${plainNum(m.after)} cm`, signedNum(m.diff), m.diff]));

  const rowH = 62;
  const panelY = photoY + photoH + 130;
  const headH = 120;
  const panelH = headH + rows.length * rowH + 24;
  drawPanel(ctx, PAD_X, panelY, CONTENT_W, panelH);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = `900 60px ${FONT}`;
  const headline = comparison.days === 0
    ? t('Mesmo dia')
    : t('{n} dias de evolução', { n: comparison.days });
  fitFont(ctx, headline, CONTENT_W - 80, 60, 900, 34);
  ctx.fillText(headline, CARD_WIDTH / 2, panelY + 78);

  rows.forEach(([label, range, diffText, diff], i) => {
    const ry = panelY + headH + i * rowH;
    ctx.textAlign = 'left';
    ctx.fillStyle = MUTED;
    ctx.font = `700 28px ${FONT}`;
    ctx.fillText(label, PAD_X + 40, ry + 30);
    ctx.textAlign = 'right';
    ctx.fillStyle = deltaColor(diff);
    ctx.font = `800 30px ${FONT}`;
    ctx.fillText(diffText, CARD_WIDTH - PAD_X - 40, ry + 30);
    const diffW = ctx.measureText(diffText).width;
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 28px ${FONT}`;
    ctx.fillText(range, CARD_WIDTH - PAD_X - 40 - diffW - 20, ry + 30);
  });

  await drawFooter(ctx, CARD_HEIGHT - 214, t('Monte o seu treino'), refCode ? cardUrl(refCode) : '');

  return new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
}

// `before`/`after`: { src, dateLabel } — src é o data URL da foto.
export async function shareBeforeAfter(comparison, before, after) {
  trackFeature('share_before_after');
  const refCode = myRefCode();
  const [imgBefore, imgAfter] = await Promise.all([loadImage(before.src), loadImage(after.src)]);
  const blob = await renderBeforeAfterCard(
    comparison,
    { img: imgBefore, dateLabel: before.dateLabel },
    { img: imgAfter, dateLabel: after.dateLabel },
    refCode,
  );
  return shareImageBlob(blob, 'antes-e-depois-eafit.png', t('Antes e depois'), t('Meu antes e depois no EAFIT 💪 Monte o seu: {SHARE_CARD_URL}', { SHARE_CARD_URL: cardUrl(refCode) }));
}

// Imagem 4:5 (post do Instagram) com o QR do link de divulgação, para levar
// à academia, a eventos ou mostrar num vídeo. `code` é o código de quem divulga.
const QR_CARD_HEIGHT = 1350;

export async function renderInviteQrCard(code) {
  const url = ambassadorLink(code, 'qr');
  const canvas = document.createElement('canvas');
  canvas.width = CARD_WIDTH;
  canvas.height = QR_CARD_HEIGHT;
  const ctx = canvas.getContext('2d');

  drawBackground(ctx, CARD_WIDTH, QR_CARD_HEIGHT);
  await drawTopBar(ctx, 64, '');

  ctx.textAlign = 'center';
  ctx.fillStyle = ORANGE_LIGHT;
  ctx.font = `800 30px ${FONT}`;
  setTracking(ctx, 4);
  ctx.fillText(t('TREINE COMIGO NO EAFIT'), CARD_WIDTH / 2, 250);
  setTracking(ctx, 0);

  const qrSize = 640;
  drawQrPanel(ctx, url, (CARD_WIDTH - qrSize) / 2, 300, qrSize);

  ctx.fillStyle = '#ffffff';
  ctx.font = `800 40px ${FONT}`;
  ctx.fillText(t('Aponte a câmera e crie sua conta'), CARD_WIDTH / 2, 1030);
  ctx.fillStyle = MUTED;
  ctx.font = `600 30px ${FONT}`;
  ctx.fillText(t('Monte, registre e acompanhe seus treinos'), CARD_WIDTH / 2, 1084);

  ctx.fillStyle = ORANGE_LIGHT;
  ctx.font = `700 32px ${FONT}`;
  setTracking(ctx, 2);
  ctx.fillText(`${SHARE_URL_LABEL} · ${code.toUpperCase()}`, CARD_WIDTH / 2, 1230);
  setTracking(ctx, 0);

  return new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
}

export async function shareInviteQr(code) {
  const blob = await renderInviteQrCard(code);
  return shareImageBlob(blob, `eafit-qr-${code}.png`, 'EAFIT', t('Treine comigo no EAFIT 💪 Acesse: {link}', { link: ambassadorLink(code, 'qr') }));
}

// Peças do card para os módulos de esporte (modules/corrida/runShareCard.js)
// montarem o próprio card com a mesma marca, fundo e rodapé.
export const cardKit = {
  CARD_WIDTH, CARD_HEIGHT, PAD_X, CONTENT_W, FONT, ORANGE, ORANGE_LIGHT, MUTED,
  drawBackground, drawPanel, drawStatBox, drawFooter, drawLogo, setTracking, fitFont, roundedRectPath,
  shareImageBlob, cardUrl, formatCardDate,
  STORY_THEMES, drawStoryBackground, drawStoryScrim, drawStoryTop, drawStoryKicker,
  drawStoryHero, drawStoryStats, drawStoryPills, drawStoryFooter, drawStoryTitle,
};
