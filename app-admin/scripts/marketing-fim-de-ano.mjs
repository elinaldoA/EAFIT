// Pacote de Natal, Ano Novo e verão: stories narrados, 1 Reel e 1 carrossel.
//
//   EDGE_TTS=.../edge-tts SAIDA=pasta node scripts/marketing-fim-de-ano.mjs   (dentro de app-admin)
//   ONLY=<nome> ou ONLY=imagens
//
// Sem SAIDA grava em app-react/public/landing/img/marketing. Não entra na fila. Nunca falar de preço; nada de
// "compensar" ou "queimar" a ceia; a mensagem de Natal não vende nada.
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FONT, H, W, background, clamp, easeOut, roundRect, text } from '../src/lib/reelRender.js';
import { renderVideo } from './marketing-corrida-launch.mjs';
import { big, button, card, makeFrame, pressed, tap } from './marketing-reels-dezembro.mjs';
import { narratedWav, narration } from './marketing-reels-dezembro-voz.mjs';
import { check, end, hook, rows, title } from './marketing-stories-dezembro.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SITE_MEDIA = join(root, 'app-react', 'public', 'landing', 'img', 'marketing');
const OUT = process.env.SAIDA || SITE_MEDIA;
const MUSIC = join(root, 'app-admin', 'music');
const ACCENT = '#f97316';
const GREEN = '#4ade80';
const YELLOW = '#facc15';
const MUTED = '#a1a1aa';
const TAU = Math.PI * 2;

// ---------- enfeites, desenhados por cima da cena ----------
function snow(ctx, t) {
  ctx.save();
  ctx.fillStyle = '#ffffff';
  for (let i = 0; i < 70; i += 1) {
    const x = ((i * 353) % W) + 40 * Math.sin(t * 0.8 + i);
    const y = ((i * 271 + t * (60 + (i % 5) * 28)) % (H + 80)) - 40;
    ctx.globalAlpha = 0.16 + (i % 4) * 0.09;
    ctx.beginPath();
    ctx.arc(x, y, 3 + (i % 4) * 2, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

function fireworks(ctx, t) {
  const colors = ['#f97316', '#facc15', '#4ade80', '#60a5fa', '#f472b6'];
  ctx.save();
  for (let k = 0; k < 5; k += 1) {
    const age = (t + k * 0.62) % 1.9;
    const cycle = Math.floor((t + k * 0.62) / 1.9);
    const cx = 160 + ((k * 431 + cycle * 233) % (W - 320));
    const cy = 200 + ((k * 173 + cycle * 97) % 380) + (k % 2) * 1100;
    const r = 220 * easeOut(age / 1.1);
    ctx.fillStyle = colors[(k + cycle) % colors.length];
    ctx.globalAlpha = 0.75 * clamp(1 - age / 1.5);
    for (let i = 0; i < 22; i += 1) {
      const a = (i / 22) * TAU;
      ctx.beginPath();
      ctx.arc(cx + r * Math.cos(a), cy + r * Math.sin(a) + 40 * age * age, 7, 0, TAU);
      ctx.fill();
    }
  }
  ctx.restore();
}

function sun(ctx, t) {
  ctx.save();
  ctx.translate(W - 130, 130);
  ctx.rotate(t * 0.35);
  ctx.strokeStyle = YELLOW;
  ctx.fillStyle = YELLOW;
  ctx.lineWidth = 14;
  ctx.lineCap = 'round';
  ctx.globalAlpha = 0.85;
  ctx.beginPath();
  ctx.arc(0, 0, 66, 0, TAU);
  ctx.fill();
  for (let i = 0; i < 12; i += 1) {
    const a = (i / 12) * TAU;
    const len = i % 2 ? 122 : 144;
    ctx.beginPath();
    ctx.moveTo(90 * Math.cos(a), 90 * Math.sin(a));
    ctx.lineTo(len * Math.cos(a), len * Math.sin(a));
    ctx.stroke();
  }
  ctx.restore();
}

function tree(ctx, cx, top, lt) {
  ctx.save();
  ctx.fillStyle = '#15803d';
  [[0, 200], [130, 280], [270, 360]].forEach(([dy, half], i) => {
    const p = easeOut((lt - i * 0.18) / 0.35);
    ctx.beginPath();
    ctx.moveTo(cx, top + dy);
    ctx.lineTo(cx + half * p, top + dy + 250);
    ctx.lineTo(cx - half * p, top + dy + 250);
    ctx.fill();
  });
  ctx.fillStyle = '#78350f';
  ctx.fillRect(cx - 40, top + 520, 80, 90);
  const colors = ['#ef4444', '#facc15', '#60a5fa', '#f97316'];
  [[-60, 200], [70, 230], [-140, 380], [20, 340], [150, 420], [-230, 495], [-40, 480], [120, 505], [260, 500]].forEach(([x, y], i) => {
    if (lt < 0.6 + i * 0.08) return;
    ctx.fillStyle = colors[i % colors.length];
    ctx.globalAlpha = 0.65 + 0.35 * Math.sin(lt * 5 + i);
    ctx.beginPath();
    ctx.arc(cx + x, top + y, 22, 0, TAU);
    ctx.fill();
  });
  ctx.restore();
}

const decorate = (scenes, deco) => scenes.map(([dur, draw]) => [dur, (ctx, lt, assets) => {
  draw(ctx, lt, assets);
  deco(ctx, lt);
}]);

// Fecho de Natal: logo com gorro, sem chamada de venda.
const christmasEnd = (headline, sub) => [3, (ctx, lt, { natal }) => {
  const w = 460;
  const h = (natal.height * w) / natal.width;
  ctx.save();
  ctx.globalAlpha = easeOut(lt / 0.5);
  ctx.drawImage(natal, (W - w) / 2, 380, w, h);
  ctx.restore();
  big(ctx, headline, 980, lt, { size: 100, delay: 0.2 });
  big(ctx, sub, 1240, lt, { size: 52, color: MUTED, delay: 0.9 });
}];

const list = (head, items, { dur = 3.6, step = 190, y = 620 } = {}) => [dur, (ctx, lt) => {
  title(ctx, head, lt);
  rows(ctx, items, y, lt, { step, mark: true });
}];

export const PIECES = {
  // ---------- Natal ----------
  'natal-curto': {
    deco: snow,
    scenes: [
      hook('Dezembro corrido?'),
      [3.8, (ctx, lt) => {
        title(ctx, 'Quanto tempo você tem?', lt);
        [20, 30, 45].forEach((min, i) => {
          button(ctx, `${min} min`, W / 2, 720 + i * 210, { w: 640, h: 150, size: 64, color: i === 0 && lt > 1.5 ? ACCENT : '#2c2c33', ink: i === 0 && lt > 1.5 ? '#0e0e12' : '#fff', scale: i === 0 ? pressed(lt, 1.5) : 1 });
        });
        tap(ctx, W / 2, 720, lt, 1.5);
        big(ctx, 'O treino do dia fica mais curto', 1400, lt, { size: 54, delay: 2 });
      }],
      end('Curto também conta'),
    ],
    voice: [['Dezembro corrido?'], ['Escolha vinte, trinta ou quarenta e cinco minutos, e o treino do dia encurta.'], ['Treino curto também conta. Link na bio.']],
  },
  'natal-viagem': {
    deco: snow,
    scenes: [
      hook('Vai viajar nas festas?'),
      list('Mobilidade em qualquer lugar', ['Quadril', 'Ombros', 'Tornozelo', 'Coluna']),
      end('Leve o treino na mala'),
    ],
    voice: [['Vai viajar nas festas?'], ['Faça uma rotina guiada de mobilidade, sem precisar de aparelho.'], ['Leve o treino na mala. Link na bio.']],
  },
  'natal-plano': {
    deco: snow,
    scenes: [
      hook('O plano para depois da ceia'),
      [3.2, (ctx, lt) => {
        title(ctx, 'O plano:', lt);
        big(ctx, '“Dia 26 eu volto.”', 800, lt, { size: 84, delay: 0.4 });
      }],
      [3.4, (ctx, lt) => {
        title(ctx, 'Dia 26:', lt);
        big(ctx, 'Sofá.', 760, lt, { size: 200, color: ACCENT, delay: 0.4 });
        big(ctx, 'Panetone.', 1060, lt, { size: 120, delay: 1.2 });
      }],
      end('Dia 27 ainda vale'),
    ],
    voice: [['O plano para depois da ceia.'], ['O plano: dia vinte e seis eu volto.'], ['Dia vinte e seis: sofá e panetone.'], ['Tudo bem. Dia vinte e sete ainda vale. Link na bio.']],
  },
  'natal-mensagem': {
    deco: snow,
    scenes: [
      [4, (ctx, lt) => {
        tree(ctx, W / 2, 520, lt);
        big(ctx, 'Feliz Natal!', 1300, lt, { size: 130, delay: 0.6 });
      }],
      [3.8, (ctx, lt) => {
        big(ctx, 'Que não falte descanso, companhia e saúde', 760, lt, { size: 96 });
      }],
      christmasEnd('Boas festas', 'Da equipe EAFIT'),
    ],
    voice: [['Feliz Natal!'], ['Que não falte descanso, companhia e saúde.'], ['Boas festas, da equipe É A Fit.']],
  },

  // ---------- Ano Novo ----------
  'ano-meta': {
    deco: fireworks,
    scenes: [
      hook('Qual é a sua meta de 2027?'),
      list('Escolha um alvo', ['Treinar 3 vezes por semana', 'Subir a carga no supino', 'Correr os primeiros 5 km'], { step: 220 }),
      end('Meta com prazo anda'),
    ],
    voice: [['Qual é a sua meta para dois mil e vinte e sete?'], ['Treinar três vezes por semana, subir a carga ou correr os primeiros cinco quilômetros.'], ['Escolha um alvo e comece. Link na bio.']],
  },
  'ano-feliz': {
    deco: fireworks,
    scenes: [
      [3.2, (ctx, lt) => {
        big(ctx, 'Feliz', 640, lt, { size: 150 });
        big(ctx, '2027', 860, lt, { size: 330, color: ACCENT, delay: 0.4 });
      }],
      [3.6, (ctx, lt) => {
        big(ctx, 'Um passo de cada vez, o ano inteiro', 780, lt, { size: 96 });
      }],
      end('Comece o ano em movimento'),
    ],
    voice: [['Feliz dois mil e vinte e sete!'], ['Um passo de cada vez, o ano inteiro.'], ['Comece o ano em movimento. Link na bio.']],
  },

  // ---------- Verão ----------
  'verao-agua': {
    deco: sun,
    scenes: [
      hook('Calor pede água'),
      list('Beba ao longo do dia', ['Antes de treinar', 'Durante o treino', 'Depois de terminar'], { step: 230 }),
      end('Não espere a sede apertar'),
    ],
    voice: [['Calor pede água.'], ['Beba antes, durante e depois do treino.'], ['Não espere a sede apertar. Link na bio.']],
  },
  'verao-horario': {
    deco: sun,
    scenes: [
      hook('Qual horário para correr no verão?'),
      [3.8, (ctx, lt) => {
        title(ctx, 'Fuja do sol forte', lt);
        [['Manhã cedo', GREEN], ['10h às 16h: evite', '#f87171'], ['Fim da tarde', GREEN]].forEach(([label, color], i) => {
          const p = easeOut((lt - 0.2 - i * 0.4) / 0.3);
          if (p <= 0) return;
          const x = 100 + (1 - p) * 700;
          card(ctx, x, 640 + i * 230, W - 200, 180, { stroke: color });
          text(ctx, label, { x: W / 2 + (1 - p) * 700, y: 700 + i * 230, size: 56, color, align: 'center' });
        });
        big(ctx, 'Use protetor solar', 1420, lt, { size: 56, delay: 1.8 });
      }],
      end('Escolha bem a hora'),
    ],
    voice: [['Qual horário para correr no verão?'], ['Prefira a manhã cedo ou o fim da tarde. Evite o sol das dez às dezesseis, e use protetor.'], ['Escolha bem a hora. Link na bio.']],
  },
  'verao-sinais': {
    deco: sun,
    scenes: [
      hook('Passou mal no calor?'),
      [4.2, (ctx, lt) => {
        title(ctx, 'Pare se sentir', lt);
        rows(ctx, ['Tontura', 'Náusea', 'Dor de cabeça', 'Fraqueza fora do normal'], 580, lt);
        big(ctx, 'Procure sombra, hidrate-se e peça ajuda', 1390, lt, { size: 50, color: YELLOW, delay: 1.8 });
      }],
      end('Seu corpo avisa'),
    ],
    voice: [['Passou mal no calor?'], ['Pare se sentir tontura, náusea, dor de cabeça ou fraqueza. Procure sombra, hidrate-se e peça ajuda.'], ['Seu corpo avisa. Link na bio.']],
  },
  'verao-clima': {
    deco: sun,
    scenes: [
      hook('Vai correr com esse calor?'),
      [3.8, (ctx, lt) => {
        title(ctx, 'O app mostra o clima', lt);
        card(ctx, 100, 660, W - 200, 330);
        big(ctx, '31 °C', 730, lt, { size: 190, color: ACCENT, delay: 0.3 });
        card(ctx, 100, 1060, W - 200, 280, { stroke: YELLOW });
        big(ctx, 'Calor: beba água antes e diminua um pouco o ritmo', 1100, lt, { size: 50, delay: 1.1 });
      }],
      end('Saiba antes de sair'),
    ],
    voice: [['Vai correr com esse calor?'], ['O É A Fit Run mostra o clima e avisa quando está quente demais.'], ['Saiba antes de sair. Link na bio.']],
  },

  // ---------- Reel de fim de dezembro ----------
  'reel-ano': {
    deco: fireworks,
    reel: true,
    scenes: [
      [2.2, (ctx, lt) => big(ctx, 'O que você construiu em dezembro?', 720, lt, { size: 100 })],
      [3.4, (ctx, lt) => {
        title(ctx, 'Retrospectiva do mês', lt);
        [['14', 'treinos concluídos'], ['5 dias', 'maior sequência'], ['236', 'séries feitas']].forEach(([value, label], i) => {
          const p = easeOut((lt - 0.2 - i * 0.5) / 0.35);
          if (p <= 0) return;
          const x = 100 + (1 - p) * 700;
          card(ctx, x, 560 + i * 270, W - 200, 230);
          text(ctx, value, { x: x + 50, y: 600 + i * 270, size: 100, color: ACCENT });
          text(ctx, label, { x: x + 52, y: 720 + i * 270, size: 40, color: MUTED });
        });
      }],
      [3, (ctx, lt) => {
        big(ctx, 'Muito ou pouco, foi seu', 700, lt, { size: 110 });
        if (lt > 1) check(ctx, W / 2, 1180, 170);
      }],
      [2.6, (ctx, lt) => big(ctx, 'Em janeiro, continue de onde parou', 720, lt, { size: 96 })],
      end('Veja o seu mês'),
    ],
    voice: [['O que você construiu em dezembro?'], ['A retrospectiva do mês mostra treinos, séries e a sua maior sequência.'], ['Muito ou pouco, foi seu.'], ['Em janeiro, continue de onde parou.'], ['Veja o seu mês no É A Fit. Link na bio.']],
  },
};

export const CAROUSEL = {
  name: 'verao-treino',
  cover: 'Treino no verão',
  slides: [
    ['Hidrate-se', 'Água antes, durante e depois. Não espere a sede apertar.'],
    ['Escolha a hora', 'Ao ar livre, prefira manhã cedo ou fim da tarde.'],
    ['Alivie a roupa', 'Peças leves e claras, boné e protetor solar.'],
    ['Escute o corpo', 'Tontura, náusea ou dor de cabeça: pare, procure sombra e ajuda.'],
  ],
  cta: 'Registre sua água e seus treinos no app.',
  caption: 'Verão chegando e o treino continua ☀️\nSalve estes cuidados e mande para quem treina com você.\nTem alguma condição de saúde? Procure orientação profissional.\nComece agora. Link na bio 👇\n\n#verao #treino #corrida #hidratacao #EAFIT',
};

// ---------- carrossel (feed 4:5) ----------
const IW = 1080;
const IH = 1350;
function wrapped(ctx, str, x, y, size, { color = '#fff', weight = 800, maxWidth = IW - 180 } = {}) {
  ctx.fillStyle = color;
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.textBaseline = 'top';
  let line = '';
  let yy = y;
  for (const word of str.split(' ')) {
    const next = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(next).width > maxWidth) {
      ctx.fillText(line, x, yy);
      yy += size * 1.2;
      line = word;
    } else line = next;
  }
  ctx.fillText(line, x, yy);
  return yy + size * 1.2;
}

function page(draw) {
  const canvas = createCanvas(IW, IH);
  const ctx = canvas.getContext('2d');
  ctx.save();
  ctx.scale(1, IH / H);
  background(ctx);
  ctx.restore();
  sun(ctx, 0);
  draw(ctx);
  ctx.textAlign = 'center';
  wrapped(ctx, 'eafit.com.br', IW / 2, IH - 90, 40, { color: ACCENT });
  return canvas.toBuffer('image/jpeg', 90);
}

function carousel({ name, cover, slides, cta }, logo) {
  const pages = [
    page(ctx => {
      const y = wrapped(ctx, cover, 90, 480, 120);
      wrapped(ctx, 'Deslize →', 90, y + 40, 46, { color: MUTED, weight: 500 });
    }),
    ...slides.map(([head, body], i) => page(ctx => {
      wrapped(ctx, String(i + 1), 90, 150, 200, { color: ACCENT });
      const y = wrapped(ctx, head, 90, 480, 82);
      wrapped(ctx, body, 90, y + 40, 56, { color: '#d4d4d8', weight: 500 });
    })),
    page(ctx => {
      ctx.save();
      roundRect(ctx, IW / 2 - 130, 250, 260, 260, 56);
      ctx.clip();
      ctx.drawImage(logo, IW / 2 - 151, 229, 302, 302);
      ctx.restore();
      ctx.textAlign = 'center';
      const y = wrapped(ctx, cta, IW / 2, 620, 72);
      wrapped(ctx, 'Comece agora. Link na bio.', IW / 2, y + 60, 46, { color: MUTED, weight: 500 });
    }),
  ];
  pages.forEach((jpg, i) => writeFileSync(join(OUT, `${name}-${i + 1}.jpg`), jpg));
  console.log('ok', name, pages.length, 'imagens');
}

export const fileOf = (name, piece) => `${piece.reel ? name : `story-${name}`}.mp4`;

async function main() {
  mkdirSync(OUT, { recursive: true });
  const only = process.env.ONLY;
  const logo = await loadImage(readFileSync(join(root, 'app-react', 'public', 'icon-512.png')));
  const natal = await loadImage(readFileSync(join(SITE_MEDIA, 'logos-natal', 'eafit-logo-natal-transparente-quadrado-1080.png')));
  if (!only || only === 'imagens') carousel(CAROUSEL, logo);
  if (only === 'imagens') return;
  const songs = ['song.mp3', 'song-2.mp3', 'song-3.mp3'];
  for (const [i, [name, piece]] of Object.entries(PIECES).entries()) {
    if (only && name !== only) continue;
    const scenes = decorate(piece.scenes, piece.deco);
    const script = piece.voice.map(scene => scene.map(line => [0.1, line]));
    const voice = narration(`fim-${name}`, scenes.map(([d]) => d), script);
    const timed = scenes.map(([, draw], n) => [voice.durations[n], draw]);
    const file = fileOf(name, piece);
    const song = { song: join(MUSIC, songs[i % 3]), start: 14 + (i % 9) * 11 }; // dentro da faixa mais curta (135 s)
    await renderVideo(relative(SITE_MEDIA, join(OUT, file)), voice.total, { song: narratedWav(`fim-${name}`, voice, song), start: 0 }, makeFrame(timed, { logo, natal }), null);
    console.log('ok', file, voice.total, 's');
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
