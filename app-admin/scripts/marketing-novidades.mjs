// Vídeos das novidades e séries de fim de ano (marketing/roteiros-novidades.md), com telas reais do app no tema claro.
//
//   SHOTS=pasta-das-capturas EDGE_TTS=.../edge-tts node app-admin/scripts/marketing-novidades.mjs
//   ONLY=retrospectiva ...
//
// Grava em marketing. Não entra na fila. Nunca dizer "grátis" nem falar de preço.
import { loadImage } from '@napi-rs/canvas';
import { mkdirSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { W, easeOut, roundRect } from '../src/lib/reelRender.js';
import { renderVideo } from './marketing-corrida-launch.mjs';
import { big, makeFrame } from './marketing-reels-dezembro.mjs';
import { narratedWav, narration } from './marketing-reels-dezembro-voz.mjs';
import { end, hook, title } from './marketing-stories-dezembro.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const OUT = join(root, 'app-react', 'public', 'landing', 'img', 'marketing');
const DEST = join(root, 'marketing');
const SHOTS = process.env.SHOTS;

// Celular com a captura, sem véu; o destaque é só um contorno. `box` = [x1, y1, x2, y2] em frações da tela.
// `top`: faixa livre no alto, para a câmera não cobrir capturas que começam sem respiro.
const screen = (heading, shot, box, seconds = 4, top = 0) => [seconds, (ctx, lt, assets) => {
  title(ctx, heading, lt);
  const img = assets[shot];
  const h = 1180;
  const ih = h - top;
  const w = (ih * img.width) / img.height;
  const x = (W - w) / 2;
  const y = 500 + (1 - easeOut(lt / 0.4)) * 200;
  ctx.save();
  // Moldura de smartphone: aro metálico, borda preta e botões laterais.
  ctx.fillStyle = '#52525b';
  roundRect(ctx, x - 32, y + 190, 14, 90, 6);
  ctx.fill();
  roundRect(ctx, x - 32, y + 300, 14, 90, 6);
  ctx.fill();
  roundRect(ctx, x + w + 18, y + 240, 14, 150, 6);
  ctx.fill();
  ctx.fillStyle = '#a1a1aa';
  roundRect(ctx, x - 26, y - 26, w + 52, h + 52, 72);
  ctx.fill();
  ctx.fillStyle = '#09090b';
  roundRect(ctx, x - 20, y - 20, w + 40, h + 40, 66);
  ctx.fill();
  roundRect(ctx, x, y, w, h, 44);
  ctx.clip();
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(x, y, w, h);
  ctx.drawImage(img, x, y + top, w, ih);
  ctx.restore();
  // Câmera frontal, na faixa vazia do topo da captura.
  ctx.fillStyle = '#09090b';
  roundRect(ctx, x + w / 2 - 60, y + 10, 120, 30, 15);
  ctx.fill();
  if (box && lt > 0.9) {
    const [x1, y1, x2, y2] = box;
    const pad = 8 + 4 * Math.sin(lt * 7);
    ctx.save();
    ctx.strokeStyle = '#f97316';
    ctx.lineWidth = 9;
    roundRect(ctx, x + x1 * w - pad, y + top + y1 * ih - pad, (x2 - x1) * w + pad * 2, (y2 - y1) * ih + pad * 2, 24);
    ctx.stroke();
    ctx.restore();
  }
}];

const frac = (x1, y1, x2, y2) => [x1 / 360, y1 / 732, x2 / 360, y2 / 732];

const VIDEOS = {
  '2026-12-15_story_retrospectiva': {
    scenes: [hook('Quanto você treinou em 2026?'), screen('Sua retrospectiva do ano', 'retro', frac(185, 235, 229, 256), 5), end('Poste a sua no EAFIT App')],
    voice: ['Quanto você treinou em dois mil e vinte e seis?', 'No EAFIT App, toque em dois mil e vinte e seis e veja treinos, tempo, volume e recordes.', 'Poste a sua. Link na bio.'],
  },
  '2026-12-19_reel_modo-viagem': {
    scenes: [hook('Vai viajar e ficar sem academia?'), screen('Um toque troca o treino de hoje', 'treino', frac(84, 382, 277, 399)), screen('Uns 20 minutos, sem equipamento', 'viagem', null, 4.5), end('Seu plano continua igual no EAFIT App')],
    voice: ['Vai viajar e ficar sem academia?', 'No treino de hoje, toque em viajando.', 'Entra um circuito de uns vinte minutos, sem equipamento.', 'Seu plano continua igual. EAFIT App, link na bio.'],
  },
  '2026-12-22_story_corrida-da-virada': {
    scenes: [hook('Como você vai virar o ano?'), screen('20 km de 26/12 a 02/01', 'virada', [207 / 1082, 640 / 2201, 1010 / 1082, 719 / 2201], 5), end('Entre no desafio pelo EAFIT App')],
    voice: ['Como você vai virar o ano?', 'Corrida da virada: some vinte quilômetros entre vinte e seis de dezembro e dois de janeiro.', 'Entre no desafio pelo EAFIT App. Link na bio.'],
  },
  '2026-12-29_story_dupla': {
    scenes: [hook('Quem vai com você em janeiro?'), screen('Chame sua dupla', 'dupla-botao', frac(29, 582, 176, 609)), screen('Um acompanha o outro', 'dupla-placar', null), end('Mande o convite pelo EAFIT App')],
    voice: ['Quem vai com você em janeiro?', 'Um toque cria o desafio de vinte e um dias.', 'Mande o código, e um acompanha o outro.', 'Chame sua dupla no EAFIT App. Link na bio.'],
  },
  '2027-01-03_reel_desafio-21-dias': {
    scenes: [hook('21 dias. Começa amanhã.'), screen('De 04/01 a 24/01', 'desafio21', frac(29, 530, 101, 559), 5), end('Cada treino conta no EAFIT App')],
    voice: ['Vinte e um dias. Começa amanhã.', 'De quatro a vinte e quatro de janeiro. Abra a aba Amigos e toque em participar.', 'Cada dia treinado conta. EAFIT App, link na bio.'],
  },
  '2026-12-26_story_ceia-1-voltar': {
    scenes: [hook('Comeu bem na ceia? Ótimo.'), hook('Hoje é só retomar.'), end('Retome a rotina no EAFIT App')],
    voice: ['Comeu bem na ceia? Ótimo.', 'Sem culpa. Hoje é só retomar.', 'Retome a rotina no EAFIT App. Link na bio.'],
  },
  '2026-12-27_story_ceia-2-agua': {
    scenes: [hook('Água e prato normal'), hook('Nada de pular refeição'), end('Volte ao normal com o EAFIT App')],
    voice: ['Hoje é água e prato normal.', 'Nada de compensar pulando refeição.', 'Volte ao normal com o EAFIT App. Link na bio.'],
  },
  '2026-12-28_story_ceia-3-primeiro-treino': {
    scenes: [hook('O primeiro treino depois da ceia'), screen('Comece leve: 20 minutos contam', 'treino', null, 5), end('Seu treino está no EAFIT App')],
    voice: ['E o primeiro treino depois da ceia?', 'Comece leve. Vinte minutos já contam.', 'Seu treino está no EAFIT App. Link na bio.'],
  },
  // Story de temporada que a fila automática publica: vai para o site, no mesmo endereço.
  'story-temporada': {
    site: true,
    scenes: [hook('O Natal chegou no EAFIT'), screen('Conquista Treino de Natal', 'natal', [8 / 360, 4 / 779, 352 / 360, 72 / 779], 5, 54), end('Feche o ano treinando no EAFIT App')],
    voice: ['O Natal chegou no EAFIT.', 'Treine no dia vinte e quatro, ou faça três treinos de dezoito a vinte e seis de dezembro, e ganhe a conquista Treino de Natal.', 'Feche o ano treinando no EAFIT App. Link na bio.'],
  },
  'story-run-km': {
    site: true,
    scenes: [
      hook('Sua corrida, km por km'),
      screen('Distância e ritmo ao vivo', 'run-ao-vivo', [16 / 360, 362 / 779, 344 / 360, 440 / 779], 5),
      screen('A voz avisa cada km', 'run-ao-vivo', [226 / 360, 113 / 779, 342 / 360, 145 / 779], 4),
      end('Corra com o EAFIT App'),
    ],
    voice: ['Sua corrida, quilômetro por quilômetro.', 'No EAFIT Run, você acompanha a distância e o ritmo ao vivo.', 'E a voz avisa a cada quilômetro, sem você olhar para o celular.', 'Corra com o É A Fit App. Link na bio.'],
  },
  'story-qual-vibe-v3': {
    site: true,
    song: 2, // a mesma do story do Run
    scenes: [
      hook('Qual é a sua vibe?'),
      hook('Musculação ou Corrida?'),
      screen('Time Musculação: treino do dia', 'treino-hoje', [32 / 360, 383 / 779, 328 / 360, 430 / 779], 4),
      screen('Time Musculação: série por série', 'ao-vivo', [31 / 360, 262 / 779, 329 / 360, 314 / 779], 4),
      screen('Time Musculação: sua evolução', 'evolucao', [14 / 360, 470 / 779, 346 / 360, 702 / 779], 4),
      screen('Time Corrida: ritmo ao vivo', 'run-ao-vivo', [16 / 360, 362 / 779, 344 / 360, 440 / 779], 4),
      screen('Time Corrida: corra com amigos', 'run-inicio', [14 / 360, 158 / 779, 346 / 360, 537 / 779], 4),
      end('O EAFIT App se adapta a você'),
    ],
    voice: [
      'Qual é a sua vibe?',
      'Musculação ou corrida?',
      'No time musculação, o treino do dia já está montado.',
      'Você marca série por série, com carga sugerida e descanso cronometrado.',
      'E acompanha a sua evolução semana a semana.',
      'No time corrida, veja distância e ritmo ao vivo, com aviso por voz.',
      'Depois, compartilhe suas corridas e torça pelos amigos.',
      'Os dois? Melhor ainda. O EAFIT App se adapta a você.',
    ],
  },
};

const SHOT_NAMES = ['treino', 'viagem', 'retro', 'virada', 'dupla-botao', 'dupla-placar', 'desafio21', 'natal', 'run-ao-vivo', 'treino-hoje', 'ao-vivo', 'evolucao', 'run-inicio'];
const assets = { logo: await loadImage(join(root, 'app-react', 'public', 'icon-512.png')) };
for (const name of SHOT_NAMES) assets[name] = await loadImage(join(SHOTS, `${name}.png`));
mkdirSync(DEST, { recursive: true });

for (const [i, [name, video]] of Object.entries(VIDEOS).entries()) {
  if (process.env.ONLY && !name.includes(process.env.ONLY)) continue;
  const voice = narration(name, video.scenes.map(([d]) => d), video.voice.map(line => [[0.1, line]]));
  const timed = video.scenes.map(([, draw], n) => [voice.durations[n], draw]);
  // Uma faixa diferente por vídeo.
  const song = join(root, 'marketing', `song00${video.song || (i % 6) + 1}.mp3`);
  const mix = narratedWav(name, voice, { song, start: 12 });
  await renderVideo(relative(OUT, join(video.site ? OUT : DEST, `${name}.mp4`)), voice.total, { song: mix, start: 0 }, makeFrame(timed, assets), null);
  console.log('ok', name, voice.total, 's');
}
