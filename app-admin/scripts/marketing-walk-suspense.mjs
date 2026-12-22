// Vídeos de SUSPENSE do EAFIT Walk (14 peças, 9:16): texto animado, pegadas no caminho e música, sem telas do app
// e sem citar função do módulo. Textos: marketing/walk-textos-pecas.md. Peças 1 a 12 fecham com a logo do EAFIT App
// e "Em breve"; a 13 revela o nome e a 14 pede o cadastro (eafit.com.br/walk).
//
//   node app-admin/scripts/marketing-walk-suspense.mjs          (precisa do ffmpeg no PATH)
//   ONLY=07 node app-admin/scripts/marketing-walk-suspense.mjs  (uma peça)
//   OPEN=1 node app-admin/scripts/marketing-walk-suspense.mjs   (peça "já abriu", para 01/01/2027; com FEED=1 sai a de feed)
//   FEED=1 node app-admin/scripts/marketing-walk-suspense.mjs   (versão de feed 4:5, 1080x1350, em marketing/walk-videos/feed/)
//
// Saída: marketing/walk-videos/walk-peca-NN.mp4 (fora da pasta servida pelo site; nada vai para a fila de postagem).
// Trilha: mp3 reais de marketing/song00N.mp3 (rodízio, ver songFor()).
import { GlobalFonts, createCanvas, loadImage } from '@napi-rs/canvas';
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeWav } from './marketing-reels-audio.mjs';
import { AUDIO_STYLES } from '../src/lib/reelAudio.js';
import { SCENES } from './walk-scenes.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const FEED = process.env.FEED === '1';
const STORY = process.env.STORY === '1'; // Stories: 14 peças curtas (12 a 14 s), textos próprios, trilha e trecho diferentes dos Reels
// REEL=1: os Reels também no padrão do feed (só texto, pegadas, laranja), com fecho "EAFIT Walk · Em breve".
const OPEN = process.env.OPEN === '1'; // peça única de abertura ("EAFIT Walk já abriu")
const LOOK = STORY || OPEN || process.env.REEL === '1';
const OUT = join(root, 'marketing', 'walk-videos', ...(FEED ? ['feed'] : []), ...(STORY ? ['story'] : []));
const FEED_H = 1350; // 4:5
const FEED_Y = 250; // janela recortada do quadro 9:16 (pega o texto, a logo e o botão; deixa o topo e o rodapé)
const W = 1080;
const H = 1920;
const FPS = 24;
const FONT = LOOK ? 'InterL' : 'Arial, Helvetica, sans-serif';
const GREEN = LOOK ? '#f97316' : '#22c55e'; // Stories seguem o padrão do feed: fundo escuro, laranja, só texto
const GREEN_SOFT = LOOK ? '#d4d4d8' : '#86efac';
if (LOOK) GlobalFonts.registerFromPath(join(root, 'app-react', 'node_modules', '@fontsource-variable', 'inter', 'files', 'inter-latin-wght-normal.woff2'), 'InterL');

// Cada peça: cenas de texto [início, fim, texto]; `style`/`bpm`/`shift` definem a trilha; `end` = fecho
// ('soon' = logo do EAFIT App + Em breve; 'name' = revela o EAFIT Walk; 'list' = pedido de cadastro).
const PIECES = [
  { n: '01', scene: 's01', dur: 16, scenes: [[0.6, 5.2, 'Tem alguma coisa vindo.'], [5.6, 10.2, 'Para quem calça o tênis e vai.']], end: 'soon', music: { style: 'calm', shift: 0 } },
  { n: '02', scene: 's02', dur: 16, scenes: [[0.6, 4.2, 'Você não precisa correr.'], [4.6, 7.4, 'Sério.'], [7.8, 10.8, 'Basta andar.']], end: 'soon', music: { style: 'bright', shift: 2 } },
  { n: '03', scene: 's03', dur: 16, scenes: [[0.6, 4.8, 'O mais difícil é até ali.'], [5.2, 7.6, 'A porta.'], [8, 11.4, 'Depois, o resto anda sozinho.']], end: 'soon', music: { style: 'run', bpm: 104, shift: 3 } },
  { n: '04', scene: 's04', dur: 16, scenes: [[0.6, 4.8, 'Com quem você caminharia hoje?'], [5.2, 7.8, 'Pensou em alguém?'], [8.2, 11.6, 'Marca essa pessoa.']], end: 'soon', music: { style: 'energy', shift: 0 } },
  { n: '05', scene: 's05', dur: 16, scenes: [[0.6, 5.4, 'Tem alguém esperando você levantar.'], [5.8, 9.6, 'E ele não aceita desculpa.']], end: 'soon', music: { style: 'bright', shift: -2 } },
  { n: '06', scene: 's06', dur: 16, scenes: [[0.6, 4.4, '10 minutos contam.'], [4.8, 7.2, 'Hoje.'], [7.6, 10.8, 'E amanhã de novo.']], end: 'soon', music: { style: 'calm', shift: 5 } },
  { n: '07', scene: 's07', dur: 16, scenes: [[0.6, 5.2, 'Não tem idade pra começar.'], [5.6, 10.2, 'Só tem o primeiro passo.']], end: 'soon', music: { style: 'calm', shift: -2 } },
  { n: '08', scene: 's08', dur: 16, scenes: [[0.6, 5.2, 'Qual música te tira de casa?'], [5.6, 8.8, 'Aquela.']], end: 'soon', music: { style: 'run', bpm: 116, shift: 5 } },
  { n: '09', scene: 's09', dur: 16, scenes: [[0.6, 5.4, 'Todo dia tem uma desculpa.'], [5.8, 10.6, 'E quase todo dia tem uma brecha.']], end: 'soon', music: { style: 'calm', shift: 3 } },
  { n: '10', scene: 's10', dur: 16, scenes: [[0.6, 4.6, 'O caminho de sempre.'], [5, 8.6, 'Você sabe qual é.']], end: 'soon', music: { style: 'bright', shift: 5 } },
  { n: '11', scene: 's11', dur: 16, scenes: [[0.6, 3.8, 'Um dia.'], [4.2, 7.2, 'Depois outro.'], [7.6, 10.4, 'E mais um.']], end: 'soon', music: { style: 'energy', shift: 3 } },
  { n: '12', scene: 's12', dur: 16, scenes: [[0.8, 4.8, 'Quase.'], [5.4, 10, 'Está chegando.']], end: 'soon', music: { style: 'electric', shift: 0 } },
  { n: '13', dur: 20, scenes: [[0.6, 3.6, 'Agora você sabe o nome.']], end: 'name', music: { style: 'run', bpm: 124, shift: 0 } },
  { n: '14', scene: 's14', dur: 20, scenes: [[0.6, 4, 'Entra na lista.'], [4.4, 8, 'Deixa seu e-mail.'], [8.4, 11.6, 'A gente avisa no dia.']], end: 'list', music: { style: 'bright', shift: 0 } },
];

// Stories (STORY=1): só texto, no padrão visual do feed (sem ilustração), textos curtos próprios. Fecho "EAFIT App · Em breve"; a 13 revela o nome e a 14 pede o cadastro.
const STORIES = [
  { n: '01', scene: 's02', dur: 12, scenes: [[0.6, 3.4, 'Bom dia.'], [3.8, 7, 'Já olhou pela janela?']], end: 'soon', music: { style: 'calm', shift: 0 } },
  { n: '02', scene: 's03', dur: 12, scenes: [[0.6, 4, 'Cinco minutos até a porta.'], [4.4, 7, 'Só isso.']], end: 'soon', music: { style: 'bright', shift: 2 } },
  { n: '03', scene: 's06', dur: 12, scenes: [[0.6, 4, 'Hoje você anda quanto?'], [4.4, 7.4, 'Qualquer coisa conta.']], end: 'soon', music: { style: 'calm', shift: 5 } },
  { n: '04', scene: 's04', dur: 12, scenes: [[0.6, 3.6, 'Chama alguém.'], [4, 7, 'Fica mais fácil.']], end: 'soon', music: { style: 'energy', shift: 0 } },
  { n: '05', scene: 's08', dur: 12, scenes: [[0.6, 3.6, 'Põe a música.'], [4, 7, 'O resto vem junto.']], end: 'soon', music: { style: 'run', bpm: 116, shift: 5 } },
  { n: '06', scene: 's09', dur: 12, scenes: [[0.6, 3, 'Choveu?'], [3.4, 7, 'Olha a brecha.']], end: 'soon', music: { style: 'calm', shift: 3 } },
  { n: '07', scene: 's01', dur: 12, scenes: [[0.6, 4.4, 'O tênis está na porta.'], [4.8, 7.6, 'Ele está esperando.']], end: 'soon', music: { style: 'bright', shift: 0 } },
  { n: '08', scene: 's07', dur: 12, scenes: [[0.6, 3.4, 'Sem pressa.'], [3.8, 7, 'Passo é passo.']], end: 'soon', music: { style: 'calm', shift: -2 } },
  { n: '09', scene: 's11', dur: 12, scenes: [[0.6, 4.4, 'Segunda. Terça. Quarta.'], [4.8, 7.8, 'É assim que começa.']], end: 'soon', music: { style: 'energy', shift: 3 } },
  { n: '10', scene: 's10', dur: 12, scenes: [[0.6, 4, 'Qual é o seu caminho?'], [4.4, 7.6, 'Conta nos comentários.']], end: 'soon', music: { style: 'bright', shift: 5 } },
  { n: '11', scene: 's05', dur: 12, scenes: [[0.6, 4, 'Ele já sabe a hora.'], [4.4, 6.6, 'E você?']], end: 'soon', music: { style: 'bright', shift: -2 } },
  { n: '12', scene: 's12', dur: 12, scenes: [[0.6, 4, 'Vem aí algo novo.'], [4.4, 7.6, 'Para quem caminha.']], end: 'soon', music: { style: 'electric', shift: 0 } },
  { n: '13', dur: 14, scenes: [[0.6, 3.6, 'Agora tem nome.']], end: 'name', music: { style: 'run', bpm: 124, shift: 0 } },
  { n: '14', scene: 's14', dur: 14, scenes: [[0.6, 3.6, 'Entra na lista.'], [4, 7, 'A gente avisa no dia.']], end: 'list', music: { style: 'bright', shift: 0 } },
];
// Peça de abertura (OPEN=1): só texto, padrão do feed, fecho "JÁ ABRIU" com o caminho até o app.
const OPEN_PIECES = [
  { n: 'aberto', dur: 16, scenes: [[0.6, 4.6, 'O EAFIT Walk já abriu.'], [5, 9.4, 'Agora é só andar.']], end: 'open', music: { style: 'run', bpm: 116, shift: 0 } },
];
const LIST = (OPEN ? OPEN_PIECES : STORY ? STORIES : PIECES).map(({ scene, ...p }) => (LOOK ? p : { scene, ...p })); // Stories não usam ilustração

const clamp = (x) => Math.min(1, Math.max(0, x));
const ease = (x) => 1 - (1 - clamp(x)) ** 3;

function bpmOf(m) {
  if (m.style === 'run') return m.bpm || 140;
  if (m.style === 'electric') return 120;
  return (AUDIO_STYLES[m.style] || AUDIO_STYLES.energy).bpm;
}

function wrapLines(ctx, text, maxWidth) {
  const lines = [];
  let line = '';
  for (const word of text.split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(next).width > maxWidth) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

function background(ctx, t, dur) {
  if (LOOK) {
    ctx.fillStyle = '#0e0e12';
    ctx.fillRect(0, 0, W, H);
    const g = ctx.createRadialGradient(W + 160 - 60 * (t / dur), -160, 0, W + 160 - 60 * (t / dur), -160, 1000);
    g.addColorStop(0, 'rgba(249,115,22,.40)');
    g.addColorStop(1, 'rgba(249,115,22,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    return;
  }
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#0f1a14');
  bg.addColorStop(1, '#09100c');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);
  const gx = W * (0.25 + 0.5 * (t / dur));
  const glow = ctx.createRadialGradient(gx, H * 0.18, 0, gx, H * 0.18, W * 0.8);
  glow.addColorStop(0, 'rgba(34,197,94,.30)');
  glow.addColorStop(1, 'rgba(34,197,94,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);
}

// Pegadas: um passo por batida, subindo pelo caminho em curva leve, esquerda e direita alternadas.
function footprints(ctx, t, beat, mode, name) {
  const stepEvery = beat * 2;
  const total = Math.floor(t / stepEvery);
  const life = 3.6;
  for (let i = Math.max(0, total - 9); i <= total; i += 1) {
    const born = i * stepEvery;
    const age = t - born;
    if (age < 0) continue;
    const a = ease(age / 0.25) * (1 - clamp((age - (life - 1)) / 1));
    if (a <= 0) continue;
    const prog = (age / life);
    const left = i % 2 === 0;
    let x = W / 2 + Math.sin(i * 0.5) * 120 + (left ? -62 : 62);
    let y = 1700 - prog * 360;
    if (mode === 'name') {
      // converge para o centro, onde o nome aparece
      const k = clamp((t - 3.4) / 2.2);
      x += (W / 2 - x) * k * 0.7;
      y += (1420 - y) * k * 0.6;
    }
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate((left ? -1 : 1) * 0.12);
    ctx.globalAlpha = a * 0.7;
    ctx.fillStyle = name || LOOK ? GREEN : GREEN_SOFT;
    ctx.beginPath();
    ctx.ellipse(0, 0, 30, 52, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(0, 78, 22, 26, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

function drawText(ctx, text, y, size, color, alpha, scale = 1) {
  if (alpha <= 0) return;
  ctx.save();
  ctx.globalAlpha = clamp(alpha);
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `800 ${size}px ${FONT}`;
  const lines = wrapLines(ctx, text, W - 190);
  ctx.translate(W / 2, y - ((lines.length - 1) * (size + 16)) / 2);
  ctx.scale(scale, scale);
  lines.forEach((l, i) => ctx.fillText(l, 0, i * (size + 16)));
  ctx.restore();
}

// A logo (marketing/walk-logo-eafit.png) é a versão sem o gorro de Natal; o ícone atual do app está com gorro.
function logo(ctx, img, y, size, alpha) {
  ctx.save();
  ctx.globalAlpha = clamp(alpha);
  ctx.beginPath();
  ctx.roundRect(W / 2 - size / 2, y, size, size, size * 0.22);
  ctx.clip();
  const c = img.width * 0.115; // o PNG traz margem escura em volta do ícone; recorta só o ícone
  ctx.drawImage(img, c, c, img.width - 2 * c, img.height - 2 * c, W / 2 - size / 2, y, size, size);
  ctx.restore();
}

function caption(ctx, text, a) {
  if (a <= 0) return;
  ctx.save();
  ctx.globalAlpha = clamp(a);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const size = text.length > 26 ? 78 : 92;
  ctx.font = `800 ${size}px ${FONT}`;
  const lines = wrapLines(ctx, text, W - 220);
  const hh = lines.length * (size + 14) + 56;
  const cy = 1450 + (1 - a) * 30;
  ctx.fillStyle = 'rgba(8,16,12,.72)';
  ctx.beginPath(); ctx.roundRect(70, cy - hh / 2, W - 140, hh, 40); ctx.fill();
  ctx.fillStyle = '#fff';
  lines.forEach((l, i) => ctx.fillText(l, W / 2, cy - ((lines.length - 1) * (size + 14)) / 2 + i * (size + 14)));
  ctx.restore();
}

function makeFrame(piece0, img) {
  const piece = process.env.NOSCENE === '1' ? { ...piece0, scene: undefined } : piece0;
  const beat = 60 / bpmOf(piece.music);
  const lastScene = piece.scenes[piece.scenes.length - 1][1];
  const tEnd = lastScene + 0.4; // início do fecho
  return (ctx, t) => {
    background(ctx, t, piece.dur);
    const pulse = Math.exp(-(t % beat) * 7);
    const sceneA = 1 - ease((t - tEnd) / 0.5);
    if (piece.scene && sceneA > 0) {
      ctx.save();
      ctx.globalAlpha = sceneA;
      SCENES[piece.scene](ctx, t, beat);
      ctx.restore();
    }
    if (!piece.scene) footprints(ctx, t, beat, piece.end === 'name' ? 'name' : 'path', piece.end === 'name' && t > 5);
    if (LOOK) {
      // Padrão do feed: "EAFIT APP" em laranja, título grande em branco, linha de apoio cinza, site embaixo.
      const a0 = ease(t / 0.5) * sceneA;
      ctx.save();
      ctx.globalAlpha = clamp(a0);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = GREEN;
      ctx.font = `800 40px ${FONT}`;
      ctx.letterSpacing = '5px';
      ctx.fillText('EAFIT APP', 90, 770);
      ctx.letterSpacing = '0px';
      ctx.restore();
      let y = 900;
      piece.scenes.forEach(([s], i) => {
        const a = ease((t - s) / 0.6) * sceneA;
        if (a <= 0) return;
        const head = i === 0;
        const size = head ? (piece.scenes[0][2].length > 24 ? 104 : 124) : 58;
        ctx.save();
        ctx.globalAlpha = clamp(a);
        ctx.textAlign = 'left';
        ctx.textBaseline = 'alphabetic';
        ctx.fillStyle = head ? '#fff' : GREEN_SOFT;
        ctx.font = `${head ? 800 : 500} ${size}px ${FONT}`;
        const lines = wrapLines(ctx, piece.scenes[i][2], W - 180);
        const lh = Math.round(size * (head ? 1.08 : 1.35));
        const dy = (1 - ease((t - s) / 0.6)) * 30;
        lines.forEach((l, k) => ctx.fillText(l, 90, y + dy + k * lh));
        ctx.restore();
        y += lines.length * lh + (head ? 50 : 0);
      });
      ctx.save();
      ctx.globalAlpha = clamp(a0);
      ctx.textAlign = 'center';
      ctx.fillStyle = GREEN;
      ctx.font = `800 44px ${FONT}`;
      ctx.fillText('eafit.com.br', W / 2, 1810);
      ctx.restore();
    }

    if (!LOOK) for (const [s, e, text] of piece.scenes) {
      const a = ease((t - s) / 0.5) * (1 - ease((t - (e - 0.4)) / 0.4));
      if (piece.scene) caption(ctx, text, a);
      else drawText(ctx, text, 860 + (1 - ease((t - s) / 0.5)) * 46, 124, '#fff', a, 1 + 0.012 * pulse);
    }

    // fecho
    if (piece.end === 'soon') {
      const a = ease((t - tEnd) / 0.5);
      logo(ctx, img, 520, 260, a);
      drawText(ctx, LOOK ? 'EAFIT Walk' : 'EAFIT App', 910, 76, '#fff', a);
      drawText(ctx, 'EM BREVE', 1040, 110, GREEN, ease((t - tEnd - 0.3) / 0.5), 1 + 0.04 * pulse);
    } else if (piece.end === 'open') {
      const a = ease((t - tEnd) / 0.5);
      logo(ctx, img, 430, 240, a);
      drawText(ctx, 'EAFIT Walk', 790, 124, '#fff', a, 1 + 0.03 * pulse);
      drawText(ctx, 'JÁ ABRIU', 930, 110, GREEN, ease((t - tEnd - 0.3) / 0.5), 1 + 0.04 * pulse);
      drawText(ctx, 'No EAFIT App: Perfil › Meu esporte', 1060, 44, GREEN_SOFT, ease((t - tEnd - 1) / 0.5));
      drawText(ctx, 'e escolha Caminhada.', 1120, 44, GREEN_SOFT, ease((t - tEnd - 1) / 0.5));
      drawText(ctx, 'eafit.com.br/walk', 1250, 54, '#fff', ease((t - tEnd - 1.6) / 0.5));
    } else if (piece.end === 'name') {
      const a = ease((t - 5.2) / 0.6);
      logo(ctx, img, 430, 240, a);
      drawText(ctx, 'EAFIT Walk', 790, 124, '#fff', a, 1 + 0.03 * pulse);
      drawText(ctx, 'O EAFIT para quem caminha.', 930, 50, GREEN_SOFT, ease((t - 6.6) / 0.6));
      drawText(ctx, 'EM BREVE', 1060, 92, GREEN, ease((t - 8) / 0.5), 1 + 0.04 * pulse);
      drawText(ctx, 'eafit.com.br/walk', 1200, 54, '#fff', ease((t - 9.2) / 0.5));
    } else {
      const a = ease((t - tEnd) / 0.5);
      logo(ctx, img, 440, 220, a);
      drawText(ctx, 'EAFIT Walk', 790, 110, '#fff', a);
      const b = ease((t - tEnd - 0.5) / 0.5);
      if (b > 0) {
        const bw = 820;
        const bh = 110;
        const by = 1010;
        ctx.save();
        ctx.globalAlpha = b;
        ctx.translate(W / 2, by + bh / 2);
        const k = 1 + 0.035 * pulse;
        ctx.scale(k, k);
        ctx.shadowColor = LOOK ? `rgba(249,115,22,${0.5 + 0.4 * pulse})` : `rgba(34,197,94,${0.5 + 0.4 * pulse})`;
        ctx.shadowBlur = 30 + 30 * pulse;
        ctx.beginPath();
        ctx.roundRect(-bw / 2, -bh / 2, bw, bh, bh / 2);
        ctx.fillStyle = GREEN;
        ctx.fill();
        ctx.shadowBlur = 0;
        ctx.fillStyle = '#07130b';
        ctx.font = `800 42px ${FONT}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('ENTRE NA LISTA', 0, 3);
        ctx.restore();
        drawText(ctx, 'eafit.com.br/walk', by + bh + 80, 52, '#fff', b);
        drawText(ctx, 'Link na bio', by + bh + 160, 40, GREEN_SOFT, b);
      }
    }

  };
}

// Músicas reais da pasta marketing/ (song001..004.mp3): uma por peça em rodízio, com trecho inicial diferente a cada volta.
const SONGS = [['song001.mp3', 58.8], ['song002.mp3', 194], ['song003.mp3', 180], ['song004.mp3', 119]];
function songFor(piece) {
  const i = OPEN ? 1 : Number(piece.n) - 1 + (STORY ? 2 : 0); // Stories começam em outra faixa e outro trecho que os Reels
  const [name, len] = SONGS[i % SONGS.length];
  const start = Math.max(0, Math.min(Math.floor(i / SONGS.length) * 22 + (STORY ? 11 : 0), len - piece.dur - 1));
  return { file: join(root, 'marketing', name), start };
}

async function render(piece, img) {
  const song = songFor(piece);
  const file = join(OUT, `walk-${OPEN ? 'aberto' : FEED ? 'feed' : STORY ? 'story' : 'peca'}${OPEN ? (FEED ? '-feed' : '') : `-${piece.n}`}.mp4`);
  const OH = FEED ? FEED_H : H;
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  const outCanvas = FEED ? createCanvas(W, OH) : canvas;
  const outCtx = outCanvas.getContext('2d');
  const draw = makeFrame(piece, img);
  const ff = spawn('ffmpeg', [
    '-y', '-loglevel', 'error',
    '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${W}x${OH}`, '-r', String(FPS), '-i', '-',
    '-ss', String(song.start), '-i', song.file,
    '-af', `aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,afade=t=in:d=0.2,afade=t=out:st=${piece.dur - 1}:d=1`,
    '-t', String(piece.dur), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '24', '-preset', 'medium', '-profile:v', 'high',
    '-c:a', 'aac', '-b:a', '128k', '-ar', '48000', '-movflags', '+faststart', file,
  ], { stdio: ['pipe', 'inherit', 'inherit'] });
  const done = new Promise((resolve, reject) => {
    ff.on('close', (c) => (c === 0 ? resolve() : reject(new Error(`ffmpeg saiu com ${c}`))));
    ff.on('error', reject);
  });
  ff.stdin.on('error', () => {});
  for (let i = 0; i < piece.dur * FPS; i += 1) {
    draw(ctx, i / FPS);
    if (FEED) {
      outCtx.drawImage(canvas, 0, FEED_Y, W, FEED_H, 0, 0, W, FEED_H);
    }
    const rgba = Buffer.from(outCtx.getImageData(0, 0, W, OH).data.buffer);
    if (!ff.stdin.write(rgba)) await new Promise((r) => ff.stdin.once('drain', r));
  }
  ff.stdin.end();
  await done;
  console.log('ok', file);
}

mkdirSync(OUT, { recursive: true });
const img = await loadImage(join(root, 'marketing', 'walk-logo-eafit.png'));
for (const piece of LIST) {
  if (process.env.ONLY && process.env.ONLY !== piece.n) continue;
  await render(piece, img);
}
