// Versões animadas dos 5 Reels de dezembro (roteiros em marketing/reels-roteiros-dezembro.md): texto em
// movimento, prints reais do app (dados fictícios) e ilustrações onde não há print, sem atores nem personagens. Narração em
// marketing-reels-dezembro-voz.mjs.
// Vertical 1080x1920, com música.
//
//   node scripts/marketing-reels-dezembro.mjs          (dentro de app-admin; precisa do ffmpeg no PATH)
//   ONLY=anilhas node scripts/marketing-reels-dezembro.mjs
//   PREVIEW=pasta node scripts/marketing-reels-dezembro.mjs   (só um PNG por cena, para conferir)
//
// Saída: app-react/public/landing/img/marketing/reel-dez-<nome>.mp4. Não entra na fila de publicação.
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FONT, H, W, background, drawPhone, easeOut, clamp, roundRect, text } from '../src/lib/reelRender.js';
import { renderVideo } from './marketing-corrida-launch.mjs';
import { makeWav } from './marketing-reels-audio.mjs';
import { narratedWav, narration } from './marketing-reels-dezembro-voz.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const PRINTS = join(root, 'app-react', 'public', 'landing', 'img', 'app');
const OUT = join(root, 'app-react', 'public', 'landing', 'img', 'marketing');
const MUSIC = join(root, 'app-admin', 'music');
const ACCENT = '#f97316';
const GREEN = '#4ade80';
const RED = '#f87171';
const YELLOW = '#facc15';
const MUTED = '#a1a1aa';
const CARD = '#1c1c22';

// Uma trilha diferente por Reel: as faixas de app-admin/music (fora do git) e duas originais sintetizadas.
const TRACKS = {
  fantasma: { file: 'song-3.mp3', start: 8 },
  'peito-perna': { file: 'song.mp3', start: 30 },
  anilhas: { style: 'bright' },
  personal: { file: 'song-2.mp3', start: 20 },
  desenho: { style: 'energy' },
};

function audioFor(name, seconds) {
  const { file, start, style } = TRACKS[name];
  if (file) return { song: join(MUSIC, file), start };
  const wav = join(tmpdir(), `eafit-reel-dez-${name}.wav`);
  writeFileSync(wav, makeWav(seconds, { style }));
  return { song: wav, start: 0 };
}

// ---------- peças de desenho ----------

// Frase grande no centro: as palavras entram uma a uma, no ritmo da fala.
const WORD = 0.13;
export function big(ctx, str, y, lt, { size = 104, color = '#fff', delay = 0 } = {}) {
  if (lt <= delay) return;
  ctx.save();
  ctx.font = `800 ${size}px ${FONT}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  const space = ctx.measureText(' ').width;
  const rows = [[]];
  let width = 0;
  for (const word of String(str).split(' ')) {
    const w = ctx.measureText(word).width;
    if (rows.at(-1).length && width + space + w > W - 240) {
      rows.push([]);
      width = 0;
    }
    width += (rows.at(-1).length ? space : 0) + w;
    rows.at(-1).push([word, w]);
  }
  let n = 0;
  rows.forEach((row, r) => {
    let x = (W - row.reduce((sum, [, w]) => sum + w, 0) - space * (row.length - 1)) / 2;
    for (const [word, w] of row) {
      const p = easeOut((lt - delay - n * WORD) / 0.25);
      n += 1;
      if (p > 0) {
        const k = 1 + 0.25 * (1 - p);
        ctx.save();
        ctx.globalAlpha = p;
        ctx.translate(x + w / 2, y + r * size * 1.15 + size / 2 + (1 - p) * 40);
        ctx.scale(k, k);
        ctx.fillStyle = color;
        ctx.fillText(word, -w / 2, -size / 2);
        ctx.restore();
      }
      x += w + space;
    }
  });
  ctx.restore();
}

// Fundo em movimento: um segundo brilho que passeia e partículas subindo (T = tempo do vídeo).
function backdrop(ctx, T) {
  background(ctx);
  const gx = W * (0.3 + 0.35 * Math.sin(T * 0.55));
  const gy = H * (0.72 + 0.12 * Math.cos(T * 0.4));
  const glow = ctx.createRadialGradient(gx, gy, 0, gx, gy, W * 0.8);
  glow.addColorStop(0, `rgba(249,115,22,${0.16 + 0.05 * Math.sin(T * 3)})`);
  glow.addColorStop(1, 'rgba(249,115,22,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);
  ctx.save();
  for (let i = 0; i < 28; i += 1) {
    const speed = 50 + (i % 7) * 22;
    const x = ((i * 397) % W) + 30 * Math.sin(T * 0.9 + i);
    const y = H + 60 - ((i * 211 + T * speed) % (H + 120));
    ctx.fillStyle = `rgba(249,115,22,${0.12 + (i % 4) * 0.06})`;
    ctx.beginPath();
    ctx.arc(x, y, 3 + (i % 5) * 2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

const title = (ctx, str, lt, opts) => big(ctx, str, 190, lt, { size: 76, ...opts });

export function card(ctx, x, y, w, h, { color = CARD, stroke = null, r = 34 } = {}) {
  ctx.save();
  roundRect(ctx, x, y, w, h, r);
  ctx.fillStyle = color;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 4;
    ctx.stroke();
  }
  ctx.restore();
}

export function button(ctx, label, cx, cy, { w = 820, h = 116, color = ACCENT, ink = '#0e0e12', size = 40, scale = 1 } = {}) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);
  roundRect(ctx, -w / 2, -h / 2, w, h, h / 2);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.fillStyle = ink;
  ctx.font = `800 ${size}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 0, 3);
  ctx.restore();
}

// Toque do dedo: botão "afunda" e um anel se abre.
export function tap(ctx, x, y, lt, at) {
  const p = clamp((lt - at) / 0.5);
  if (p <= 0 || p >= 1) return;
  ctx.save();
  ctx.strokeStyle = `rgba(255,255,255,${1 - p})`;
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.arc(x, y, 30 + 110 * p, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}
export const pressed = (lt, at) => 1 - 0.07 * Math.max(0, 1 - Math.abs(lt - at) / 0.15);

function phone(ctx, img, lt, { top = 470, maxH = 1330, maxW = 640 } = {}) {
  const k = Math.min(maxW / img.width, maxH / img.height) * (1 + 0.025 * clamp(lt / 5));
  const w = img.width * k;
  const h = img.height * k;
  const slide = easeOut(lt / 0.7);
  drawPhone(ctx, img, (W - w) / 2, top + (1 - slide) * 900, w, h, { glow: 'rgba(249,115,22,.4)', blur: 60 });
}

// O cartão da corrida é 9:16: dentro de uma tela de celular de verdade (a mesma proporção dos outros
// prints), senão a moldura fica larga como um tablet.
function inScreen(img, w = 580, h = 1255) {
  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#0e0e12';
  ctx.fillRect(0, 0, w, h);
  const ih = (img.height * w) / img.width;
  ctx.drawImage(img, 0, (h - ih) / 2, w, ih);
  return canvas;
}

// Barra olímpica vista de frente, com as anilhas de cada lado (kg).
function barbell(ctx, y, left, right, tilt = 0, drop = 1) {
  const size = { 25: 300, 20: 270, 15: 230, 10: 190, 5: 140 };
  const color = { 25: '#ef4444', 20: '#3b82f6', 15: '#facc15', 10: '#22c55e', 5: '#e4e4e7' };
  ctx.save();
  ctx.translate(W / 2, y);
  ctx.rotate(tilt);
  ctx.fillStyle = '#8b8b94';
  roundRect(ctx, -500, -14, 1000, 28, 14);
  ctx.fill();
  for (const [side, plates] of [[-1, left], [1, right]]) {
    ctx.fillStyle = '#d4d4d8';
    ctx.fillRect(side * 262 - 14, -45, 28, 90);
    let x = 285;
    for (const kg of plates) {
      const h = size[kg];
      const px = side * (x + 32 + (1 - drop) * 260);
      ctx.fillStyle = color[kg];
      roundRect(ctx, px - 30, -h / 2, 60, h, 14);
      ctx.fill();
      ctx.fillStyle = '#0e0e12';
      ctx.font = `800 30px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(kg), px, 0);
      x += 70;
    }
  }
  ctx.restore();
}

function volumeRows(ctx, rows, y0, lt) {
  rows.forEach(([name, sets, color], i) => {
    const y = y0 + i * 150;
    const p = easeOut((lt - 0.3 - i * 0.25) / 0.8);
    text(ctx, name, { x: 100, y, size: 46, alpha: clamp(lt / 0.3) });
    text(ctx, `${Math.round(sets * p)} séries`, { x: W - 100, y, size: 46, color, align: 'right', alpha: clamp(lt / 0.3) });
    card(ctx, 100, y + 68, W - 200, 34, { r: 17 });
    if (p > 0.02) card(ctx, 100, y + 68, Math.max(34, ((W - 200) * sets * p) / 24), 34, { color, r: 17 });
  });
}

// Percurso desenhado aos poucos a partir de uma curva paramétrica (u de 0 a 1).
function route(ctx, fn, progress, { cx = W / 2, cy = 1050, s = 1 } = {}) {
  const n = 260;
  const last = Math.floor(n * clamp(progress));
  if (last < 1) return;
  ctx.save();
  ctx.strokeStyle = ACCENT;
  ctx.lineWidth = 18;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.shadowColor = 'rgba(249,115,22,.7)';
  ctx.shadowBlur = 30;
  ctx.beginPath();
  let end = [0, 0];
  for (let i = 0; i <= last; i += 1) {
    const [x, y] = fn(i / n);
    end = [cx + x * s, cy + y * s];
    if (i) ctx.lineTo(...end);
    else ctx.moveTo(...end);
  }
  ctx.stroke();
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.arc(end[0], end[1], 22, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

const TAU = Math.PI * 2;
const heart = u => {
  const a = u * TAU;
  return [24 * 16 * Math.sin(a) ** 3, -24 * (13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a))];
};
const fish = u => {
  const a = u * TAU;
  return [340 * Math.cos(a) - 240 * Math.sin(a) ** 2 / Math.SQRT2 + 60, 340 * Math.cos(a) * Math.sin(a)];
};
const noodle = u => [(u - 0.5) * 760 + 90 * Math.sin(u * 31), 220 * Math.sin(u * 17) + 90 * Math.cos(u * 43)];

// ---------- cenas ----------

// Fecho comum: logo, frase e chamada para o link da bio.
const outro = (headline, cta = 'LINK NA BIO') => [2.4, (ctx, lt, { logo }) => {
  const a = easeOut(lt / 0.5);
  ctx.save();
  ctx.globalAlpha = a;
  roundRect(ctx, W / 2 - 110, 430, 220, 220, 48);
  ctx.clip();
  ctx.drawImage(logo, W / 2 - 128, 412, 256, 256);
  ctx.restore();
  big(ctx, headline, 740, lt, { size: 96, delay: 0.15 });
  if (lt > 0.6) button(ctx, cta, W / 2, 1260, { scale: 1 + 0.025 * Math.sin(lt * 8) });
  text(ctx, 'eafit.com.br', { x: W / 2, y: 1370, size: 52, align: 'center', alpha: clamp((lt - 0.8) / 0.4) });
}];

function ghostBar(ctx, y, label, value, color) {
  card(ctx, 90, y, W - 180, 150, { stroke: color });
  text(ctx, label, { x: W / 2, y: y + 20, size: 34, color: MUTED, align: 'center' });
  text(ctx, value, { x: W / 2, y: y + 70, size: 58, color, align: 'center' });
}

export const REELS = {
  fantasma: [
    [2, (ctx, lt) => {
      big(ctx, 'Tem alguém querendo te passar', 720, lt);
    }],
    [1.8, (ctx, lt) => {
      big(ctx, 'E essa pessoa é', 600, lt, { size: 80 });
      big(ctx, 'VOCÊ', 760, lt, { size: 240, color: ACCENT, delay: 0.4 });
    }],
    [2.2, (ctx, lt) => {
      title(ctx, 'Escolha uma corrida antiga', lt);
      card(ctx, 90, 640, W - 180, 520);
      text(ctx, 'Longão no parque', { x: 140, y: 700, size: 60 });
      text(ctx, '5,20 km  ·  29:00  ·  5:35 /km', { x: 140, y: 800, size: 40, color: MUTED });
      button(ctx, 'Correr de novo contra esta (29:00)', W / 2, 1030, { w: 800, size: 36, scale: pressed(lt, 1.3) });
      tap(ctx, W / 2, 1030, lt, 1.3);
    }],
    [3.4, (ctx, lt, { img }) => {
      title(ctx, 'Está ganhando?', lt);
      phone(ctx, img['run-ao-vivo'], lt, { top: 560, maxH: 1260 });
      const [value, color] = lt < 1 ? ['8 s atrás', RED] : lt < 1.7 ? ['no mesmo ponto', YELLOW] : ['12 s à frente', GREEN];
      if (lt > 0.3) ghostBar(ctx, 380, 'Fantasma: Longão no parque', value, color);
    }],
    [2.8, (ctx, lt) => {
      title(ctx, 'Fim da corrida', lt);
      card(ctx, 90, 620, W - 180, 420, { stroke: GREEN });
      big(ctx, '12 s mais rápido', 720, lt, { size: 92, color: GREEN, delay: 0.2 });
      big(ctx, 'que a sua melhor corrida', 860, lt, { size: 44, delay: 0.4 });
      big(ctx, 'Ganhou de você!', 1250, lt, { delay: 1.4 });
    }],
    outro('Aceita o duelo?'),
  ],

  'peito-perna': [
    [1.8, (ctx, lt) => {
      big(ctx, '“Eu treino o corpo todo”', 760, lt);
    }],
    [2.4, (ctx, lt) => {
      title(ctx, 'O corpo todo:', lt);
      ['Segunda: supino', 'Terça: supino', 'Quinta: supino inclinado', 'Sexta: supino de novo'].forEach((label, i) => {
        const p = easeOut((lt - 0.2 - i * 0.35) / 0.25);
        if (p <= 0) return;
        card(ctx, 90 + (1 - p) * 900, 520 + i * 200, W - 180, 160);
        text(ctx, label, { x: 140 + (1 - p) * 900, y: 574 + i * 200, size: 52 });
      });
    }],
    [2.4, (ctx, lt) => {
      big(ctx, 'Dia de perna:', 700, lt, { size: 80 });
      big(ctx, '. . .', 860, lt, { size: 160, color: MUTED, delay: 0.8 });
      big(ctx, '(silêncio)', 1120, lt, { size: 44, color: MUTED, delay: 1.4 });
    }],
    [2.6, (ctx, lt) => {
      title(ctx, 'O app conta cada série', lt);
      text(ctx, 'Volume da semana por músculo', { x: 100, y: 520, size: 44, color: MUTED });
      volumeRows(ctx, [['Peitoral', 22, ACCENT], ['Tríceps', 16, GREEN], ['Costas', 12, GREEN], ['Quadríceps', 3, YELLOW], ['Posterior de coxa', 0, MUTED]], 640, lt);
    }],
    [2.2, (ctx, lt) => {
      title(ctx, 'E entrega:', lt);
      card(ctx, 90, 700, W - 180, 330, { stroke: YELLOW });
      big(ctx, 'Ficando para trás:', 760, lt, { size: 56, color: YELLOW, delay: 0.3 });
      big(ctx, 'Posterior de coxa, Quadríceps', 870, lt, { size: 52, delay: 0.5 });
    }],
    [1.8, (ctx, lt) => {
      big(ctx, 'Tá bom.', 700, lt, { size: 130 });
      big(ctx, 'Perna.', 900, lt, { size: 190, color: ACCENT, delay: 0.6 });
    }],
    outro('Marque quem foge do dia de perna'),
  ],

  anilhas: [
    [3, (ctx, lt) => {
      title(ctx, '80 kg no supino', lt);
      barbell(ctx, 780, [], []);
      big(ctx, 'Barra de 20...', 1050, lt, { size: 70, delay: 0.7 });
      big(ctx, 'sobram 60...', 1170, lt, { size: 70, delay: 1.3 });
      big(ctx, 'vai um...', 1290, lt, { size: 70, color: YELLOW, delay: 1.9 });
    }],
    [2, (ctx, lt) => {
      title(ctx, 'Resultado da conta:', lt);
      const tilt = 0.16 * easeOut((lt - 0.4) / 0.35) + (lt > 0.75 ? 0.012 * Math.sin(lt * 30) * Math.max(0, 1.5 - lt) : 0);
      barbell(ctx, 860, [25, 10], [5], -tilt, easeOut(lt / 0.5));
      big(ctx, 'DEU ERRADO', 1240, lt, { size: 130, color: RED, delay: 0.6 });
    }],
    [2, (ctx, lt) => {
      title(ctx, 'Um toque', lt);
      card(ctx, 90, 640, W - 180, 520);
      text(ctx, 'Supino reto com barra', { x: 140, y: 700, size: 56 });
      text(ctx, 'Série 1  ·  80 kg  ·  8 reps', { x: 140, y: 800, size: 44, color: MUTED });
      button(ctx, 'Anilhas ▼', W / 2, 1020, { w: 520, scale: pressed(lt, 1) });
      tap(ctx, W / 2, 1020, lt, 1);
    }],
    [2.6, (ctx, lt) => {
      title(ctx, 'Pronto.', lt);
      text(ctx, 'Carga total 80 kg  ·  Barra 20 kg', { x: W / 2, y: 420, size: 46, color: MUTED, align: 'center' });
      barbell(ctx, 780, [25, 5], [25, 5], 0, easeOut((lt - 0.2) / 0.6));
      big(ctx, '25 + 5 de cada lado', 1130, lt, { size: 84, color: GREEN, delay: 0.6 });
    }],
    [2, (ctx, lt) => {
      big(ctx, 'Energia no supino, não na conta', 760, lt, { size: 96 });
    }],
    outro('Já montou a barra torta?'),
  ],

  personal: [
    [2.8, (ctx, lt) => {
      title(ctx, 'Vida de personal', lt);
      ['“Que horas é a aula?”', '“Já te paguei, né?”', '“Pode remarcar?”'].forEach((msg, i) => {
        const p = easeOut((lt - 0.2 - i * 0.5) / 0.25);
        if (p <= 0) return;
        const x = i % 2 ? 190 : 90;
        card(ctx, x, 500 + i * 220 + (1 - p) * 80, W - 280, 170, { color: i % 2 ? '#14532d' : CARD });
        text(ctx, msg, { x: x + 44, y: 560 + i * 220 + (1 - p) * 80, size: 42, maxWidth: W - 340 });
      });
    }],
    [1.8, (ctx, lt) => {
      big(ctx, 'Chega de depender da memória', 780, lt);
    }],
    [3, (ctx, lt, { img }) => {
      title(ctx, 'Agende e o aluno confirma', lt);
      phone(ctx, img['pt-agenda'], lt, { top: 520 });
    }],
    [3.6, (ctx, lt) => {
      title(ctx, 'Cobre e dê baixa', lt);
      const paid = lt > 1.7;
      card(ctx, 90, 620, W - 180, 520, { stroke: paid ? GREEN : YELLOW });
      text(ctx, 'Mensalidade de dezembro', { x: 140, y: 680, size: 50 });
      text(ctx, 'R$ 150,00', { x: 140, y: 780, size: 92 });
      text(ctx, paid ? 'Recebido por Pix' : 'A receber', { x: 140, y: 920, size: 46, color: paid ? GREEN : YELLOW });
      if (!paid) button(ctx, 'Dar baixa', W / 2, 1060, { w: 520, h: 100, scale: pressed(lt, 1.6) });
      tap(ctx, W / 2, 1060, lt, 1.6);
      big(ctx, 'O pagamento é feito fora do app.', 1280, lt, { size: 46, color: MUTED, delay: 2 });
    }],
    outro('Organize seus alunos', 'PERSONAL: LINK NA BIO'),
  ],

  desenho: [
    [2, (ctx, lt) => {
      title(ctx, 'O que o seu percurso parece?', lt);
      route(ctx, heart, lt / 1.7);
    }],
    [1.2, (ctx, lt) => {
      title(ctx, 'Um coração?', lt);
      route(ctx, heart, 1);
    }],
    [1.4, (ctx, lt) => {
      title(ctx, 'Um peixe?', lt);
      route(ctx, fish, lt / 1.1, { s: 1.15 });
    }],
    [1.5, (ctx, lt) => {
      title(ctx, 'Um macarrão?', lt);
      route(ctx, noodle, lt / 1.2);
    }],
    [3, (ctx, lt, { img }) => {
      title(ctx, 'Monte o cartão da corrida', lt);
      phone(ctx, img['run-cartao'], lt, { top: 520 });
    }],
    [2, (ctx, lt) => {
      big(ctx, 'Poste e marque a gente', 720, lt);
    }],
    outro('Qual desenho sai da sua rua?'),
  ],
};

export const duration = scenes => scenes.reduce((sum, [d]) => sum + d, 0);

export function makeFrame(scenes, assets) {
  return (ctx, _im, t) => {
    backdrop(ctx, t);
    let start = 0;
    let i = 0;
    while (i < scenes.length - 1 && t >= start + scenes[i][0]) start += scenes[i++][0];
    const [dur, draw] = scenes[i];
    const lt = t - start;
    ctx.save();
    // A cena entra deslizando e segue num zoom lento.
    const zoom = 1 + 0.045 * clamp(lt / dur);
    ctx.translate(W / 2 + (i ? (1 - easeOut(lt / 0.3)) * 140 : 0), H / 2);
    ctx.scale(zoom, zoom);
    ctx.translate(-W / 2, -H / 2);
    draw(ctx, lt, assets);
    ctx.restore();
    // Transição: escurece nos últimos instantes de cada cena.
    const out = i < scenes.length - 1 ? clamp((lt - (dur - 0.12)) / 0.12) : 0;
    const into = i > 0 ? 1 - clamp(lt / 0.12) : 0;
    const veil = Math.max(out, into);
    if (veil > 0) {
      ctx.save();
      ctx.globalAlpha = veil;
      backdrop(ctx, t);
      ctx.restore();
    }
  };
}

async function main() {
  const img = {};
  for (const key of ['run-ao-vivo', 'pt-agenda', 'run-cartao']) img[key] = await loadImage(readFileSync(join(PRINTS, `${key}.webp`)));
  img['run-cartao'] = inScreen(img['run-cartao']);
  const assets = { img, logo: await loadImage(join(root, 'app-react', 'public', 'icon-512.png')) };
  const names = Object.keys(REELS).filter(n => !process.env.ONLY || n === process.env.ONLY);
  for (const name of names) {
    const scenes = REELS[name];
    const frame = makeFrame(scenes, assets);
    if (process.env.PREVIEW) {
      mkdirSync(process.env.PREVIEW, { recursive: true });
      const canvas = createCanvas(W, H);
      const ctx = canvas.getContext('2d');
      let start = 0;
      for (const [n, [dur]] of scenes.entries()) {
        frame(ctx, null, start + dur - 0.3);
        writeFileSync(join(process.env.PREVIEW, `${name}-${n}.png`), canvas.toBuffer('image/png'));
        start += dur;
      }
      continue;
    }
    // As cenas esticam o quanto a narração precisar. SAIDA=pasta grava lá, sem tocar nos arquivos do site.
    const voice = narration(name, scenes.map(([d]) => d));
    const timed = scenes.map(([, draw], i) => [voice.durations[i], draw]);
    const file = `reel-dez-${name}.mp4`;
    const target = process.env.SAIDA ? relative(OUT, join(process.env.SAIDA, file)) : file;
    await renderVideo(target, voice.total, { song: narratedWav(name, voice, audioFor(name, voice.total + 6)), start: 0 }, makeFrame(timed, assets), null);
    console.log('ok', file, voice.total, 's');
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
