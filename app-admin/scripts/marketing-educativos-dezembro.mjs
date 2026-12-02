// Curiosidades, quiz e "você sabia" (stories narrados) e 5 carrosséis educativos (feed 4:5).
//
//   EDGE_TTS=.../edge-tts SAIDA=pasta node scripts/marketing-educativos-dezembro.mjs   (dentro de app-admin)
//   ONLY=imagens        só os carrosséis
//   ONLY=<story>        um story
//
// Sem SAIDA grava em app-react/public/landing/img/marketing. Não entra na fila. Nunca falar de preço.
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FONT, W, background, clamp, easeOut, roundRect, text } from '../src/lib/reelRender.js';
import { big, card } from './marketing-reels-dezembro.mjs';
import { end, hook, renderStories, rows, title } from './marketing-stories-dezembro.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const OUT = process.env.SAIDA || join(root, 'app-react', 'public', 'landing', 'img', 'marketing');
const ACCENT = '#f97316';
const GREEN = '#4ade80';
const MUTED = '#a1a1aa';

// Número (ou palavra) gigante com a explicação embaixo.
const fact = (head, huge, sub, { size = 300, dur = 3.4 } = {}) => [dur, (ctx, lt) => {
  title(ctx, head, lt);
  big(ctx, huge, 780, lt, { size, color: ACCENT, delay: 0.3 });
  big(ctx, sub, 1220, lt, { size: 62, delay: 0.8 });
}];

// Pergunta com alternativas, contagem de 3 segundos e a resposta marcada.
function quiz(question, options, right) {
  const draw = revealed => (ctx, lt) => {
    big(ctx, question, 300, revealed ? 9 : lt, { size: 72 });
    options.forEach((label, i) => {
      const y = 720 + i * 200;
      const ok = revealed && i === right;
      const p = revealed ? 1 : easeOut((lt - 0.4 - i * 0.2) / 0.3);
      if (p <= 0) return;
      ctx.save();
      ctx.globalAlpha = p * (revealed && !ok ? 0.35 : 1);
      card(ctx, 100, y, W - 200, 160, { color: ok ? '#14532d' : '#1c1c22', stroke: ok ? GREEN : null });
      text(ctx, label, { x: W / 2, y: y + 52, size: 54, align: 'center', alpha: ctx.globalAlpha });
      ctx.restore();
    });
  };
  return [
    [3.4, draw(false)],
    [3, (ctx, lt) => {
      draw(false)(ctx, 9);
      big(ctx, String(Math.max(1, 3 - Math.floor(lt))), 1400, lt % 1, { size: 170, color: ACCENT });
    }],
    [2.6, (ctx, lt) => {
      draw(true)(ctx, lt);
      big(ctx, 'Acertou?', 1420, lt, { size: 90, delay: 0.5 });
    }],
  ];
}

export const STORIES = {
  'quiz-musculo': {
    scenes: [...quiz('Qual é o maior músculo do corpo?', ['Costas (grande dorsal)', 'Glúteo máximo', 'Quadríceps'], 1), end('Conheça o seu treino')],
    voice: [['Quiz! Qual é o maior músculo do corpo?'], [[0.05, 'Três.'], [1.05, 'Dois.'], [2.05, 'Um.']], ['É o glúteo máximo. Acertou?'], ['Conheça o seu treino. Link na bio.']],
  },
  'quiz-supino': {
    scenes: [...quiz('O supino é um exercício...', ['Composto', 'Isolado'], 0), end('Entenda cada exercício')],
    voice: [['Quiz! O supino é um exercício composto ou isolado?'], [[0.05, 'Três.'], [1.05, 'Dois.'], [2.05, 'Um.']], ['Composto: usa mais de uma articulação. Acertou?'], ['Entenda cada exercício. Link na bio.']],
  },
  'cur-600': {
    scenes: [hook('Você sabia?'), fact('O corpo humano tem', '600+', 'músculos'), end('Cuide dos seus')],
    voice: [['Você sabia?'], ['O corpo humano tem mais de seiscentos músculos.'], ['Cuide dos seus. Link na bio.']],
  },
  'cur-gluteo': {
    scenes: [hook('Você sabia?'), fact('O maior músculo do corpo é o', 'Glúteo', 'o glúteo máximo', { size: 210 }), end('Não pule o treino de perna')],
    voice: [['Você sabia?'], ['O maior músculo do corpo é o glúteo máximo.'], ['Não pule o treino de perna. Link na bio.']],
  },
  'cur-coracao': {
    scenes: [
      hook('Você sabia?'),
      [3.4, (ctx, lt) => {
        title(ctx, 'O coração também é um músculo', lt);
        const beat = 1 + 0.12 * Math.max(0, Math.sin(lt * 7)) ** 6;
        ctx.save();
        ctx.translate(W / 2, 1000);
        ctx.scale(beat, beat);
        ctx.fillStyle = ACCENT;
        ctx.beginPath();
        for (let i = 0; i <= 120; i += 1) {
          const a = (i / 120) * Math.PI * 2;
          const x = 22 * 16 * Math.sin(a) ** 3;
          const y = -22 * (13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a));
          if (i) ctx.lineTo(x, y);
          else ctx.moveTo(x, y);
        }
        ctx.fill();
        ctx.restore();
      }],
      end('Movimente-se por ele'),
    ],
    voice: [['Você sabia?'], ['O coração também é um músculo, e não para nunca.'], ['Movimente-se por ele. Link na bio.']],
  },
  'cur-ossos': {
    scenes: [hook('Você sabia?'), fact('Treino de força não é só músculo', 'Ossos', 'eles também são estimulados', { size: 230 }), end('Força faz diferença')],
    voice: [['Você sabia?'], ['Treino de força não é só músculo: os ossos também são estimulados.'], ['Força faz diferença. Link na bio.']],
  },
  'cur-descida': {
    scenes: [
      hook('Você sabia?'),
      [3.8, (ctx, lt) => {
        title(ctx, 'Na descida você aguenta mais carga', lt);
        const down = easeOut((lt - 0.6) / 2);
        card(ctx, W / 2 - 20, 650, 40, 700, { r: 20 });
        card(ctx, W / 2 - 300, 650 + 560 * down, 600, 130, { color: ACCENT });
        text(ctx, 'descida', { x: W / 2, y: 690 + 560 * down, size: 56, color: '#0e0e12', align: 'center' });
        big(ctx, 'Controle o movimento', 1450, lt, { size: 60, delay: 1.6 });
      }],
      end('Desça com controle'),
    ],
    voice: [['Você sabia?'], ['Na descida, o músculo suporta mais carga do que na subida. Por isso, controle o movimento.'], ['Desça com controle. Link na bio.']],
  },
  'app-rota': {
    scenes: [
      hook('Não sabe por onde correr?'),
      [4, (ctx, lt) => {
        title(ctx, 'Planeje a sua rota', lt);
        const pts = [[220, 1260], [330, 900], [640, 760], [870, 960], [760, 1240], [480, 1320]];
        card(ctx, 100, 620, W - 200, 820);
        ctx.save();
        ctx.strokeStyle = ACCENT;
        ctx.lineWidth = 14;
        ctx.lineCap = 'round';
        const n = clamp((lt - 0.3) / 2.4) * (pts.length - 1);
        pts.forEach(([x, y], i) => {
          if (i > n) return;
          if (i) {
            ctx.beginPath();
            ctx.moveTo(...pts[i - 1]);
            ctx.lineTo(x, y);
            ctx.stroke();
          }
          ctx.fillStyle = '#fff';
          ctx.beginPath();
          ctx.arc(x, y, 20, 0, Math.PI * 2);
          ctx.fill();
        });
        ctx.restore();
        big(ctx, 'Veja a distância e o tempo', 1500, lt, { size: 54, delay: 2.4 });
      }],
      end('Saia de casa sabendo o caminho'),
    ],
    voice: [['Não sabe por onde correr?'], ['No É A Fit Run, marque os pontos no mapa e veja a distância e o tempo.'], ['Saia sabendo o caminho. Link na bio.']],
  },
  'app-clube': {
    scenes: [
      hook('Correr sozinho cansa mais?'),
      [3.8, (ctx, lt) => {
        title(ctx, 'Monte um clube', lt);
        rows(ctx, ['1º  Ana · 42 km', '2º  Bruno · 37 km', '3º  Carla · 31 km', '4º  Você · 28 km'], 620, lt);
        big(ctx, 'Ranking de km do grupo', 1450, lt, { size: 54, delay: 1.8 });
      }],
      end('Chame a sua turma'),
    ],
    voice: [['Correr sozinho cansa mais?'], ['Crie um clube, convide pelo código e acompanhe o ranking de quilômetros.'], ['Chame a sua turma. Link na bio.']],
  },
  'app-mapa': {
    scenes: [
      hook('Onde você mais corre?'),
      [4, (ctx, lt) => {
        title(ctx, 'Mapa de calor', lt);
        ctx.save();
        ctx.strokeStyle = 'rgba(249,115,22,.28)';
        ctx.lineWidth = 16;
        const loops = Math.min(14, Math.floor(clamp(lt / 2.6) * 14));
        for (let k = 0; k <= loops; k += 1) {
          ctx.beginPath();
          ctx.ellipse(W / 2 + ((k * 37) % 90) - 45, 1000 + ((k * 53) % 110) - 55, 280 + (k % 4) * 26, 360 - (k % 3) * 40, 0.15 * (k % 5), 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.restore();
        big(ctx, 'Trechos repetidos ficam mais fortes', 1450, lt, { size: 54, delay: 2 });
      }],
      end('Veja o seu mapa'),
    ],
    voice: [['Onde você mais corre?'], ['O mapa de calor junta os seus percursos, e os trechos repetidos ficam mais fortes.'], ['Veja o seu mapa. Link na bio.']],
  },
};

// ---------- carrosséis (feed 4:5) ----------
export const CAROUSELS = {
  'edu-serie': {
    cover: 'Série, repetição e carga',
    slides: [['Repetição', 'É um movimento completo: descer e subir uma vez.'], ['Série', 'É um grupo de repetições seguidas, antes de descansar.'], ['Carga', 'É o peso usado. Anote para saber quando evoluir.'], ['Na ficha', '“3 x 10” quer dizer 3 séries de 10 repetições.']],
    cta: 'Anote cada série no app.',
    caption: 'Está começando e a ficha parece outro idioma? 🤔\nSalve este post e mande para quem acabou de entrar na academia.\nComece agora. Link na bio 👇\n\n#iniciante #academia #musculacao #treino #EAFIT',
  },
  'edu-reserva': {
    cover: 'Quanto você ainda aguentava?',
    slides: [['Repetições em reserva', 'São as repetições que você ainda faria com boa técnica ao parar.'], ['Reserva 0', 'Você chegou na falha: não sairia mais nenhuma.'], ['Reserva 1 a 3', 'Esforço alto, sem chegar na falha.'], ['Reserva 4 ou mais', 'A série ficou leve. Talvez dê para progredir.']],
    cta: 'O descanso do app se ajusta ao seu esforço.',
    caption: 'Você sabe medir o esforço de uma série? 💪\nSalve para conferir no próximo treino.\nComece agora. Link na bio 👇\n\n#treino #musculacao #hipertrofia #academia #EAFIT',
  },
  'edu-progressao': {
    cover: 'Como continuar evoluindo',
    slides: [['Mais carga', 'Suba um pouco o peso quando as repetições saírem com folga.'], ['Mais repetições', 'Com o mesmo peso, tente fazer uma ou duas a mais.'], ['Mais séries', 'Aumente o volume aos poucos, sem pressa.'], ['Antes de tudo', 'Técnica primeiro. Se o movimento piorar, volte um passo.']],
    cta: 'Veja sua carga evoluir no app.',
    caption: 'Fazendo sempre igual há semanas? 📈\nSalve estas formas de progredir.\nComece agora. Link na bio 👇\n\n#progressao #musculacao #treino #academia #EAFIT',
  },
  'edu-composto': {
    cover: 'Composto ou isolado?',
    slides: [['Composto', 'Usa mais de uma articulação e vários músculos juntos.'], ['Exemplos', 'Agachamento, supino e remada.'], ['Isolado', 'Move uma articulação e foca em um músculo.'], ['Exemplos', 'Rosca direta e cadeira extensora. Os dois tipos têm lugar no treino.']],
    cta: 'Monte e acompanhe seu treino no app.',
    caption: 'Seu treino tem mais composto ou isolado? 🏋️\nSalve e confira a sua ficha.\nComece agora. Link na bio 👇\n\n#treino #musculacao #academia #exercicios #EAFIT',
  },
  'edu-oms': {
    cover: 'Quanto se mexer por semana?',
    slides: [['150 minutos', 'Pelo menos, de atividade moderada por semana, para adultos.'], ['Ou 75 minutos', 'Se a atividade for intensa.'], ['Força 2 vezes', 'Exercícios para os principais músculos em 2 dias ou mais.'], ['Fonte: OMS', 'Diretrizes de atividade física, 2020. Cada pessoa tem o seu ponto de partida.']],
    cta: 'Registre treinos e corridas no app.',
    caption: 'Você está se movimentando o suficiente? 🚶\nSegundo a OMS, adultos devem fazer pelo menos 150 minutos de atividade moderada por semana e força em 2 dias ou mais.\nTem alguma condição de saúde? Procure orientação profissional.\nComece agora. Link na bio 👇\n\n#saude #atividadefisica #treino #corrida #EAFIT',
  },
};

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

function slide(logo, draw) {
  const canvas = createCanvas(IW, IH);
  const ctx = canvas.getContext('2d');
  // background() desenha na altura do story: reduz para caber no 4:5.
  ctx.save();
  ctx.scale(1, IH / 1920);
  background(ctx);
  ctx.restore();
  draw(ctx, logo);
  ctx.fillStyle = ACCENT;
  ctx.font = `800 40px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillText('eafit.com.br', IW / 2, IH - 90);
  return canvas.toBuffer('image/jpeg', 90);
}

function carousel(name, { cover, slides, cta }, logo) {
  const pages = [
    slide(logo, ctx => {
      const y = wrapped(ctx, cover, 90, 430, 100);
      wrapped(ctx, 'Deslize →', 90, y + 40, 46, { color: MUTED, weight: 500 });
    }),
    ...slides.map(([head, body], i) => slide(logo, ctx => {
      wrapped(ctx, String(i + 1), 90, 150, 200, { color: ACCENT });
      const y = wrapped(ctx, head, 90, 480, 82);
      wrapped(ctx, body, 90, y + 40, 56, { color: '#d4d4d8', weight: 500 });
    })),
    slide(logo, ctx => {
      ctx.save();
      roundRect(ctx, IW / 2 - 130, 230, 260, 260, 56);
      ctx.clip();
      ctx.drawImage(logo, IW / 2 - 151, 209, 302, 302);
      ctx.restore();
      ctx.textAlign = 'center';
      const y = wrapped(ctx, cta, IW / 2, 600, 72);
      wrapped(ctx, 'Comece agora. Link na bio.', IW / 2, y + 60, 46, { color: MUTED, weight: 500 });
    }),
  ];
  pages.forEach((jpg, i) => writeFileSync(join(OUT, `${name}-${i + 1}.jpg`), jpg));
  console.log('ok', name, pages.length, 'imagens');
}

async function main() {
  mkdirSync(OUT, { recursive: true });
  const only = process.env.ONLY;
  if (!only || only === 'imagens') {
    const logo = await loadImage(readFileSync(join(root, 'app-react', 'public', 'icon-512.png')));
    for (const [name, data] of Object.entries(CAROUSELS)) carousel(name, data, logo);
  }
  if (only !== 'imagens') await renderStories(STORIES);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
