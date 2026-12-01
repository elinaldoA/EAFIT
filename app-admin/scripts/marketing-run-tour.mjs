// Vídeo de LANÇAMENTO do módulo Run (EAFIT Run): um tour de ~34 s pelo que o usuário encontra no módulo, com os prints
// reais do app, música e fecho com a chamada "Comece agora · link na bio". Sai no feed como vídeo (Instagram publica como
// Reel; Facebook, TikTok e YouTube recebem o mesmo vídeo). Formato vertical 1080x1920.
//
//   node scripts/marketing-run-tour.mjs        (dentro de app-admin; precisa do ffmpeg no PATH)
//
// Saída: app-react/public/landing/img/marketing/reel-run-tour.mp4
import { loadImage } from '@napi-rs/canvas';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FONT, H, W, background, drawPhone, easeOut, clamp, roundRect, text } from '../src/lib/reelRender.js';
import { renderVideo } from './marketing-corrida-launch.mjs';
import { strongOnsets } from './marketing-stories.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const PRINTS = join(root, 'app-react', 'public', 'landing', 'img', 'app');
const ACCENT = '#f97316';
const BEAT = 60 / 128;

// [print, título, subtítulo]
export const SCENES = [
  ['run-inicio', 'O feed dos amigos', 'Veja as corridas deles, com mapa, ritmo e aplausos.'],
  ['run-clima', 'Grave com um toque', 'GPS, clima na hora e aviso quando faz muito calor.'],
  ['run-ao-vivo', 'Ao vivo, km a km', 'Tempo, ritmo médio e o último km, com aviso por voz.'],
  ['run-sua-prova', 'Plano de 5K, 10K ou meia', 'O app diz qual corrida fazer em cada dia.'],
  ['run-provas', 'Corridas perto de você', 'Filtre por 5K, 10K, 21K e 42K+.'],
  ['run-desafios', 'Desafios todo mês', 'Km do mês e ranking de km entre amigos.'],
  ['run-cartao', 'Cartão para compartilhar', 'Mapa, km, ritmo e tempo da sua corrida.'],
  ['run-tenis', 'Seus tênis, sua privacidade', 'Km de cada par e zonas onde o mapa não aparece.'],
];

const HOOK_END = 3.2;
const SCENE = 3.4;
export const TOTAL = HOOK_END + SCENES.length * SCENE + 3.6; // 34 s

export function makeFrame(imgs, logo) {
  return (ctx, _im, t) => {
    background(ctx);
    const pulse = Math.exp(-(t % BEAT) * 7);
    // Anéis que pulsam com a batida, atrás de tudo.
    ctx.save();
    ctx.strokeStyle = `rgba(249,115,22,${0.08 + 0.16 * pulse})`;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(W / 2, 1100, 420 + 80 * pulse + (t * 14) % 120, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    const drawLogo = (y, size, alpha) => {
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      ctx.roundRect(W / 2 - size / 2, y, size, size, size * 0.22);
      ctx.clip();
      ctx.drawImage(logo, W / 2 - size / 2 - size * 0.08, y - size * 0.08, size * 1.16, size * 1.16);
      ctx.restore();
    };

    // Abertura: logo, "EAFIT Run" e "Chegou hoje."
    if (t < HOOK_END + 0.1) {
      const a = clamp((t - 0.1) / 0.5) * clamp((HOOK_END - t) / 0.4);
      const dy = (1 - easeOut((t - 0.1) / 0.7)) * 50;
      drawLogo(430 + dy, 200, a);
      text(ctx, 'EAFIT RUN', { x: W / 2, y: 690 + dy, size: 64, align: 'center', alpha: a });
      text(ctx, 'Chegou hoje.', { x: W / 2, y: 830 + dy, size: 108, align: 'center', alpha: a * (1 + 0 * pulse) });
      text(ctx, 'Veja o que você vai encontrar no módulo.', { x: W / 2, y: 1090 + dy, size: 50, weight: 500, color: '#d4d4d8', align: 'center', alpha: clamp((t - 0.9) / 0.5) * clamp((HOOK_END - t) / 0.4), maxWidth: W - 220 });
      ctx.fillStyle = ACCENT;
      ctx.globalAlpha = a;
      ctx.fillRect(W / 2 - 110 * easeOut((t - 0.8) / 0.6), 1050, 220 * easeOut((t - 0.8) / 0.6), 10);
      ctx.globalAlpha = 1;
    }

    // Cenas do tour: título, subtítulo e o celular subindo com o print.
    SCENES.forEach(([key, title, sub], i) => {
      const t0 = HOOK_END + i * SCENE;
      const lt = t - t0;
      if (lt < -0.05 || lt > SCENE + 0.05) return;
      const a = clamp(lt / 0.35) * clamp((SCENE - lt) / 0.3);
      if (a <= 0) return;
      const img = imgs[key];
      // Etiqueta com o número da cena.
      ctx.save();
      ctx.globalAlpha = a;
      ctx.font = `800 34px ${FONT}`;
      const label = `EAFIT RUN · ${i + 1}/${SCENES.length}`;
      const pw = ctx.measureText(label).width + 52;
      ctx.fillStyle = ACCENT;
      roundRect(ctx, 72, 150, pw, 64, 32);
      ctx.fill();
      ctx.fillStyle = '#0e0e12';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, 72 + 26, 150 + 34);
      ctx.restore();
      const tin = easeOut(lt / 0.55);
      const y1 = text(ctx, title, { x: 72, y: 240 + (1 - tin) * 40, size: 78, alpha: a });
      text(ctx, sub, { x: 72, y: y1 + 6, size: 40, weight: 500, color: '#d4d4d8', alpha: a * clamp((lt - 0.2) / 0.4) });

      // Celular: sobe de baixo, com leve zoom e batida.
      const maxW = 660;
      const maxH = 1380;
      const base = Math.min(maxW / img.width, maxH / img.height);
      const k = base * (1 + 0.04 * clamp(lt / SCENE) + 0.01 * pulse);
      const iw = img.width * k;
      const ih = img.height * k;
      const slide = easeOut((lt - 0.1) / 0.8);
      const iy = 500 + (1 - slide) * 900;
      ctx.save();
      ctx.globalAlpha = a;
      drawPhone(ctx, img, (W - iw) / 2, iy, iw, ih, { glow: `rgba(249,115,22,${0.3 + 0.35 * pulse})`, blur: 60 + 30 * pulse });
      ctx.restore();
    });

    // Fecho: já está no ar.
    const t3 = HOOK_END + SCENES.length * SCENE;
    const a3 = clamp((t - t3) / 0.5);
    if (a3 > 0) {
      ctx.save();
      ctx.globalAlpha = a3;
      background(ctx);
      ctx.restore();
      const dy = (1 - easeOut((t - t3) / 0.6)) * 50;
      drawLogo(380 + dy, 200, a3);
      text(ctx, 'Já está no ar.', { x: W / 2, y: 650 + dy, size: 120, align: 'center', alpha: a3 });
      text(ctx, 'Abra o app, toque em Gravar e corra.', { x: W / 2, y: 930 + dy, size: 50, weight: 500, color: '#d4d4d8', align: 'center', alpha: a3, maxWidth: W - 200 });
      const inBtn = clamp((t - t3 - 0.4) / 0.45);
      if (inBtn > 0) {
        const bw = 820;
        const bh = 104;
        const by = 1180;
        ctx.save();
        ctx.globalAlpha = inBtn;
        ctx.translate(W / 2, by + bh / 2);
        const s = 1 + 0.035 * pulse;
        ctx.scale(s, s);
        ctx.shadowColor = `rgba(249,115,22,${0.5 + 0.4 * pulse})`;
        ctx.shadowBlur = 30 + 30 * pulse;
        roundRect(ctx, -bw / 2, -bh / 2, bw, bh, bh / 2);
        ctx.fillStyle = ACCENT;
        ctx.fill();
        ctx.shadowBlur = 0;
        ctx.fillStyle = '#0e0e12';
        ctx.font = `800 40px ${FONT}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('COMECE AGORA · LINK NA BIO', 0, 3);
        ctx.restore();
        text(ctx, 'eafit.com.br/corrida', { x: W / 2, y: by + bh + 40, size: 56, weight: 700, align: 'center', alpha: inBtn });
      }
    }
    ctx.fillStyle = ACCENT;
    ctx.fillRect(0, H - 14, W * clamp(t / TOTAL), 14);
  };
}

async function main() {
  const imgs = {};
  for (const [key] of SCENES) imgs[key] = await loadImage(readFileSync(join(PRINTS, `${key}.webp`)));
  const logo = await loadImage(join(root, 'app-react', 'public', 'icon-512.png'));
  const song = join(root, 'app-admin', 'music', 'song-3.mp3');
  const [start] = await strongOnsets(song, 1, 0.8, TOTAL);
  console.log('trilha', song, 'início', start);
  await renderVideo('reel-run-tour.mp4', TOTAL, { song, start: start || 0 }, makeFrame(imgs, logo), null);
  console.log('ok reel-run-tour.mp4', TOTAL, 's');
}

main();
