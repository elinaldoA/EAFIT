// Stories de dezembro (3 por faixa: bom dia, treino e criar conta), no mesmo estilo dos Reels: fundo em
// movimento, ilustrações, narração completa e música. Ilustrações, não prints: nenhum dado de pessoa real.
//
//   EDGE_TTS=.../edge-tts SAIDA=pasta node scripts/marketing-stories-dezembro.mjs   (dentro de app-admin)
//   ONLY=sono ...
//
// Sem SAIDA grava em app-react/public/landing/img/marketing/story-dez-<nome>.mp4. Não entra na fila.
import { loadImage } from '@napi-rs/canvas';
import { readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FONT, W, clamp, easeOut, roundRect, text } from '../src/lib/reelRender.js';
import { renderVideo } from './marketing-corrida-launch.mjs';
import { big, button, card, makeFrame, pressed, tap } from './marketing-reels-dezembro.mjs';
import { narratedWav, narration } from './marketing-reels-dezembro-voz.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const OUT = join(root, 'app-react', 'public', 'landing', 'img', 'marketing');
const MUSIC = join(root, 'app-admin', 'music');
const ACCENT = '#f97316';
const GREEN = '#4ade80';
const MUTED = '#a1a1aa';

// O topo e o rodapé do story ficam atrás da interface do Instagram.
export const title = (ctx, str, lt) => big(ctx, str, 280, lt, { size: 76 });
export const hook = str => [2, (ctx, lt) => big(ctx, str, 760, lt, { size: 112 })];
export const end = headline => [2.6, (ctx, lt, { logo }) => {
  ctx.save();
  ctx.globalAlpha = easeOut(lt / 0.4);
  roundRect(ctx, W / 2 - 110, 460, 220, 220, 48);
  ctx.clip();
  ctx.drawImage(logo, W / 2 - 128, 442, 256, 256);
  ctx.restore();
  big(ctx, headline, 760, lt, { size: 90 });
  if (lt > 0.5) button(ctx, 'LINK NA BIO', W / 2, 1270, { scale: 1 + 0.025 * Math.sin(lt * 8) });
  text(ctx, 'eafit.com.br', { x: W / 2, y: 1380, size: 52, align: 'center', alpha: clamp((lt - 0.7) / 0.4) });
}];

// Visto desenhado: a fonte usada não tem o caractere.
export function check(ctx, x, y, size = 40) {
  ctx.save();
  ctx.strokeStyle = GREEN;
  ctx.lineWidth = size * 0.24;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(x - size / 2, y);
  ctx.lineTo(x - size / 8, y + size * 0.36);
  ctx.lineTo(x + size / 2, y - size * 0.4);
  ctx.stroke();
  ctx.restore();
}

// Linhas que entram uma a uma, dentro de cartões.
export function rows(ctx, list, y0, lt, { step = 190, color = '#fff', mark = false } = {}) {
  list.forEach((label, i) => {
    const p = easeOut((lt - 0.2 - i * 0.35) / 0.3);
    if (p <= 0) return;
    const x = 100 + (1 - p) * 700;
    card(ctx, x, y0 + i * step, W - 200, step - 36);
    text(ctx, label, { x: x + 46, y: y0 + i * step + (step - 36) / 2 - 24, size: 44, color, maxWidth: W - 320 });
    if (mark && lt > 1.2 + i * 0.35) check(ctx, x + W - 270, y0 + i * step + (step - 36) / 2);
  });
}

// Nota de 1 a 5 em bolinhas, com a escolhida acendendo.
function scale(ctx, label, value, y, lt, delay) {
  text(ctx, label, { x: 110, y, size: 46 });
  for (let n = 1; n <= 5; n += 1) {
    const on = lt > delay && n === value;
    ctx.save();
    ctx.fillStyle = on ? ACCENT : '#2c2c33';
    ctx.beginPath();
    ctx.arc(150 + (n - 1) * 195, y + 140, on ? 62 : 50, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = on ? '#0e0e12' : '#fff';
    ctx.font = `800 40px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(n), 150 + (n - 1) * 195, y + 143);
    ctx.restore();
  }
}

function barcode(ctx, lt) {
  card(ctx, 140, 640, W - 280, 460, { color: '#ffffff' });
  ctx.save();
  ctx.fillStyle = '#0e0e12';
  let x = 220;
  for (let i = 0; x < W - 230; i += 1) {
    const w = 5 + ((i * 7) % 4) * 5;
    ctx.fillRect(x, 710, w, 320);
    x += w + 7 + ((i * 5) % 3) * 4;
  }
  ctx.fillStyle = '#ef4444';
  ctx.shadowColor = '#ef4444';
  ctx.shadowBlur = 30;
  ctx.fillRect(170, 720 + 290 * Math.abs(Math.sin(lt * 1.8)), W - 340, 8);
  ctx.restore();
}

export const STORIES = {
  checkin: {
    scenes: [
      hook('Como você está hoje?'),
      [3.2, (ctx, lt) => {
        title(ctx, 'Check-in em segundos', lt);
        scale(ctx, 'Energia', 4, 560, lt, 0.6);
        scale(ctx, 'Sono', 3, 840, lt, 1.2);
        scale(ctx, 'Humor', 5, 1120, lt, 1.8);
      }],
      end('Comece o dia sabendo como você está'),
    ],
    voice: [['Bom dia! Como você está hoje?'], ['Marque energia, sono e humor em segundos.'], ['Faça o seu check-in. Link na bio.']],
  },
  sono: {
    scenes: [
      hook('Dormiu pouco?'),
      [3.2, (ctx, lt) => {
        title(ctx, 'Registre o seu sono', lt);
        card(ctx, 100, 620, W - 200, 330);
        big(ctx, '5 h 30', 690, lt, { size: 190, color: ACCENT, delay: 0.3 });
        card(ctx, 100, 1020, W - 200, 270, { stroke: '#facc15' });
        big(ctx, 'Noite curta: pegue mais leve hoje', 1065, lt, { size: 54, delay: 1 });
      }],
      end('Sono também é treino'),
    ],
    voice: [['Dormiu pouco?'], ['Registre as horas, e o app avisa quando é melhor pegar mais leve.'], ['Sono também é treino. Link na bio.']],
  },
  respiracao: {
    scenes: [
      hook('Dia puxado?'),
      [4.2, (ctx, lt) => {
        title(ctx, 'Respiração guiada', lt);
        const phase = lt % 3.6;
        const k = phase < 1.6 ? phase / 1.6 : phase < 2.2 ? 1 : 1 - (phase - 2.2) / 1.4;
        ctx.save();
        ctx.fillStyle = 'rgba(249,115,22,.22)';
        ctx.strokeStyle = ACCENT;
        ctx.lineWidth = 10;
        ctx.beginPath();
        ctx.arc(W / 2, 950, 170 + 190 * k, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
        text(ctx, phase < 1.6 ? 'Inspire' : phase < 2.2 ? 'Segure' : 'Solte', { x: W / 2, y: 915, size: 76, align: 'center' });
      }],
      end('Um minuto para respirar'),
    ],
    voice: [['Dia puxado?'], ['Faça uma respiração guiada: inspire, segure e solte.'], ['Tire um minuto para respirar. Link na bio.']],
  },
  texto: {
    scenes: [
      hook('Preguiça de anotar a comida?'),
      [4, (ctx, lt) => {
        title(ctx, 'Escreva o que comeu', lt);
        const phrase = '2 ovos mexidos e uma banana';
        card(ctx, 100, 600, W - 200, 170, { stroke: ACCENT });
        text(ctx, phrase.slice(0, Math.floor(clamp(lt / 1.4) * phrase.length)), { x: 140, y: 660, size: 46 });
        if (lt > 1.5 && lt < 2.2) {
          button(ctx, 'Ler o texto', W / 2, 880, { w: 460, h: 100, scale: pressed(lt, 1.9) });
          tap(ctx, W / 2, 880, lt, 1.9);
        }
        if (lt > 2.2) rows(ctx, ['Ovo mexido · 2 un.', 'Banana · 1 un.'], 860, lt - 2.2);
      }],
      end('Anote do seu jeito'),
    ],
    voice: [['Preguiça de anotar a comida?'], ['Escreva o que comeu, e o app separa os alimentos para você conferir.'], ['Anote do seu jeito. Link na bio.']],
  },
  codigo: {
    scenes: [
      hook('Tem embalagem?'),
      [3.4, (ctx, lt) => {
        title(ctx, 'Leia o código de barras', lt);
        barcode(ctx, lt);
        big(ctx, 'O produto vai para o seu diário', 1190, lt, { size: 56, delay: 1.2 });
      }],
      end('Menos digitação'),
    ],
    voice: [['Tem embalagem?'], ['Leia o código de barras e adicione o produto ao seu diário.'], ['Menos digitação. Link na bio.']],
  },
  compras: {
    scenes: [
      hook('Da dieta ao mercado'),
      [3.8, (ctx, lt) => {
        title(ctx, 'Lista de compras pronta', lt);
        rows(ctx, ['Arroz · 1,4 kg', 'Peito de frango · 1,1 kg', 'Banana · 7 un.', 'Ovos · 14 un.'], 580, lt, { mark: true });
      }],
      end('Importe sua dieta'),
    ],
    voice: [['Da dieta ao mercado.'], ['Com a sua dieta importada, o app monta a lista de compras dos próximos dias.'], ['Importe sua dieta. Link na bio.']],
  },
  ficha: {
    scenes: [
      hook('Sua ficha está no papel?'),
      [3.8, (ctx, lt) => {
        title(ctx, 'Mande uma foto ou cole o texto', lt);
        rows(ctx, ['Supino reto · 4 x 10', 'Remada curvada · 4 x 10', 'Agachamento · 4 x 8', 'Rosca direta · 3 x 12'], 600, lt, { mark: true });
        big(ctx, 'Confira e salve', 1400, lt, { size: 56, color: MUTED, delay: 1.8 });
      }],
      end('Traga a sua ficha'),
    ],
    voice: [['Sua ficha está no papel?'], ['Mande uma foto ou cole o texto. Depois é só conferir e salvar.'], ['Traga a sua ficha. Link na bio.']],
  },
  gpx: {
    scenes: [
      hook('Já corre com relógio ou outro app?'),
      [3.8, (ctx, lt) => {
        title(ctx, 'Importe suas corridas', lt);
        rows(ctx, ['corrida-parque.gpx', 'longao.fit'], 640, lt, { step: 230, mark: true });
        big(ctx, 'Arquivos GPX ou FIT', 1200, lt, { size: 64, color: ACCENT, delay: 1.2 });
      }],
      end('Não comece do zero'),
    ],
    voice: [['Já corre com relógio ou outro aplicativo?'], ['Importe os arquivos G P X ou FIT para o É A Fit Run.'], ['Não comece do zero. Link na bio.']],
  },
  conta: {
    scenes: [
      hook('Ainda sem conta?'),
      [3.4, (ctx, lt) => {
        title(ctx, 'Um toque', lt);
        button(ctx, 'Continuar com o Google', W / 2, 900, { w: 800, h: 140, color: '#ffffff', size: 46, scale: pressed(lt, 1.4) });
        tap(ctx, W / 2, 900, lt, 1.4);
        if (lt > 2) {
          big(ctx, 'Conta criada', 1120, lt - 2, { size: 80, color: GREEN });
          check(ctx, W / 2, 1310, 110);
        }
      }],
      end('Comece hoje'),
    ],
    voice: [['Ainda sem conta?'], ['É um toque: continuar com o Google.'], ['Comece hoje. Link na bio.']],
  },
};

// Música: as três faixas do projeto, cada story num trecho diferente.
const SONGS = ['song.mp3', 'song-2.mp3', 'song-3.mp3'];

export async function renderStories(STORIES_TO_RENDER) {
  const assets = { logo: await loadImage(join(root, 'app-react', 'public', 'icon-512.png')) };
  for (const [i, [name, story]] of Object.entries(STORIES_TO_RENDER).entries()) {
    if (process.env.ONLY && name !== process.env.ONLY) continue;
    const script = story.voice.map(scene => scene.map(line => (Array.isArray(line) ? line : [0.1, line])));
    const voice = narration(`story-${name}`, story.scenes.map(([d]) => d), script);
    const timed = story.scenes.map(([, draw], n) => [voice.durations[n], draw]);
    const file = `story-dez-${name}.mp4`;
    const target = process.env.SAIDA ? relative(OUT, join(process.env.SAIDA, file)) : file;
    const song = { song: join(MUSIC, SONGS[i % 3]), start: 12 + (i % 9) * 11 }; // dentro da faixa mais curta (135 s)
    await renderVideo(target, voice.total, { song: narratedWav(`story-${name}`, voice, song), start: 0 }, makeFrame(timed, assets), null);
    console.log('ok', file, voice.total, 's');
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) renderStories(STORIES);
