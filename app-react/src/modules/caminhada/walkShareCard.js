import { cardKit, coverRect } from '../../lib/shareCard';
import { myRefCode } from '../../lib/myRef';
import { trackFeature } from '../../lib/tracking';
import { t } from '../../lib/i18n';
import { formatDuration, formatKm, formatSteps, walkSteps } from './walks';
import { projectRoute } from '../corrida/route';
import { drawFullMap, drawMapCredit } from '../corrida/runShareCard';

// Cards 9:16 de uma caminhada para os stories e o status: com o percurso sobre o
// mapa em tela cheia, só os passos (com um anel) ou por cima da foto da pessoa.
const {
  CARD_WIDTH, CARD_HEIGHT, PAD_X, CONTENT_W, FONT, MUTED,
  drawPanel, drawLogo, setTracking, fitFont,
  shareImageBlob, cardUrl, formatCardDate,
  STORY_THEMES, drawStoryBackground, drawStoryScrim, drawStoryTop, drawStoryKicker,
  drawStoryHero, drawStoryStats, drawStoryFooter, drawStoryTitle,
} = cardKit;

const THEME = STORY_THEMES.walk;

// Pela hora em que começou; sem ela (caminhada antiga), o nome genérico.
export function walkTitle(walk) {
  if (!walk.startedAt) return t('Minha caminhada');
  const h = new Date(walk.startedAt).getHours();
  if (h >= 5 && h < 12) return t('Caminhada da manhã');
  if (h >= 12 && h < 18) return t('Caminhada da tarde');
  return t('Caminhada da noite');
}

const drawWalkTop = walk => ctx => drawStoryTop(ctx, THEME, formatCardDate(new Date(`${walk.walk_date}T12:00:00`)), { label: t('Caminhada') });

const statsOf = walk => [
  [`${formatKm(walk.distance_m)} km`, t('distância')],
  [formatDuration(walk.duration_s), t('tempo')],
];

function drawBottom(ctx, walk, { hero = true, stats = statsOf(walk) } = {}) {
  drawStoryKicker(ctx, THEME, t('MINHA CAMINHADA'), CARD_HEIGHT - 760);
  drawStoryTitle(ctx, walkTitle(walk), CARD_HEIGHT - 675);
  if (hero) {
    drawStoryHero(ctx, THEME, formatSteps(walkSteps(walk)), t('PASSOS'), CARD_HEIGHT - 425, 270);
  }
  drawStoryStats(ctx, THEME, stats, CARD_HEIGHT - 385);
  if (hero && walk.steps == null) {
    ctx.textAlign = 'left';
    ctx.font = `600 24px ${FONT}`;
    ctx.fillStyle = MUTED;
    ctx.fillText(t('passos estimados pela distância'), PAD_X, CARD_HEIGHT - 220);
  }
}

function drawStepsRing(ctx, walk) {
  const cx = CARD_WIDTH / 2;
  const cy = 790;
  const r = 410;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineWidth = 34;
  ctx.strokeStyle = 'rgba(255,255,255,0.07)';
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
  const g = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
  g.addColorStop(0, THEME.accent);
  g.addColorStop(1, THEME.deep);
  ctx.strokeStyle = g;
  ctx.shadowColor = THEME.accent;
  ctx.shadowBlur = 40;
  ctx.beginPath(); ctx.arc(cx, cy, r, -Math.PI / 2, Math.PI * 1.5); ctx.stroke();
  ctx.restore();

  ctx.textAlign = 'center';
  ctx.font = `400 110px ${FONT}`;
  ctx.fillText('👣', cx, cy - 190);
  const steps = formatSteps(walkSteps(walk));
  ctx.fillStyle = '#ffffff';
  fitFont(ctx, steps, r * 1.7, 290, 900, 110);
  ctx.fillText(steps, cx, cy + 105);
  ctx.font = `800 52px ${FONT}`;
  ctx.fillStyle = THEME.accent;
  setTracking(ctx, 8);
  ctx.fillText(t('PASSOS'), cx, cy + 210);
  setTracking(ctx, 0);
  if (walk.steps == null) {
    ctx.font = `600 27px ${FONT}`;
    ctx.fillStyle = MUTED;
    ctx.fillText(t('estimados pela distância'), cx, cy + 265);
  }
}

// opts.style: 'mapa' (padrão; sem percurso cai nos passos) ou 'passos'.
export async function renderWalkCard(walk, refCode = myRefCode(), opts = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = CARD_WIDTH;
  canvas.height = CARD_HEIGHT;
  const ctx = canvas.getContext('2d');
  drawStoryBackground(ctx, CARD_WIDTH, CARD_HEIGHT, THEME);

  const map = (opts.style || 'mapa') === 'mapa' && walk.route?.length > 0;
  if (map) {
    const loaded = await drawFullMap(ctx, walk, { x: 110, y: 240, w: CARD_WIDTH - 220, h: CARD_HEIGHT - 1110 }, { color: THEME.deep });
    drawStoryScrim(ctx, CARD_WIDTH, CARD_HEIGHT, CARD_HEIGHT - 1010);
    if (loaded) drawMapCredit(ctx, CARD_HEIGHT - 815);
    await drawWalkTop(walk)(ctx);
    drawBottom(ctx, walk);
  } else {
    await drawWalkTop(walk)(ctx);
    drawStepsRing(ctx, walk);
    drawStoryKicker(ctx, THEME, t('MINHA CAMINHADA'), CARD_HEIGHT - 545);
    drawStoryTitle(ctx, walkTitle(walk), CARD_HEIGHT - 460);
    drawStoryStats(ctx, THEME, statsOf(walk), CARD_HEIGHT - 385);
  }

  await drawStoryFooter(ctx, THEME, t('Caminhe com o EAFIT Walk'), refCode ? cardUrl(refCode) : '');
  return new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
}

export const WALK_PHOTO_STATS = ['percurso', 'passos', 'distancia', 'tempo'];

// Card 9:16 com a foto da pessoa de fundo. `show` escolhe o que aparece.
export async function renderWalkPhotoCard(walk, img, show = {}) {
  const on = k => show[k] !== false;
  const canvas = document.createElement('canvas');
  canvas.width = CARD_WIDTH;
  canvas.height = CARD_HEIGHT;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#09090d';
  ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);
  const r = coverRect(img.naturalWidth || img.width, img.naturalHeight || img.height, CARD_WIDTH, CARD_HEIGHT);
  ctx.drawImage(img, r.x, r.y, r.w, r.h);
  drawStoryScrim(ctx, CARD_WIDTH, CARD_HEIGHT, CARD_HEIGHT - 1010);
  await drawWalkTop(walk)(ctx);

  const shape = on('percurso') && walk.route?.length ? projectRoute(walk.route, 340, 340, 24) : null;
  if (shape) {
    ctx.save();
    ctx.translate(CARD_WIDTH - PAD_X - 340, 230);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    shape.paths.forEach(d => {
      const path = new Path2D(d);
      ctx.strokeStyle = 'rgba(255,255,255,0.96)'; ctx.lineWidth = 14; ctx.stroke(path);
      ctx.strokeStyle = THEME.deep; ctx.lineWidth = 9; ctx.stroke(path);
    });
    ctx.restore();
  }

  ctx.shadowColor = 'rgba(0,0,0,0.6)';
  ctx.shadowBlur = 18;
  const [distance, time] = statsOf(walk);
  drawBottom(ctx, walk, { hero: on('passos'), stats: [on('distancia') && distance, on('tempo') && time].filter(Boolean) });
  ctx.shadowBlur = 0;

  await drawStoryFooter(ctx, THEME, t('Caminhe com o EAFIT Walk'));
  return new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.92));
}

const shareText = (walk, refCode) => t('Caminhei {km} km em {tempo} no EAFIT Walk 🚶 Venha caminhar comigo: {link}', { km: formatKm(walk.distance_m), tempo: formatDuration(walk.duration_s), link: cardUrl(refCode) });

export async function shareWalkCard(walk, prepared, opts) {
  trackFeature('share_walk');
  const refCode = myRefCode();
  const blob = (await prepared) || await renderWalkCard(walk, refCode, opts);
  return shareImageBlob(blob, 'minha-caminhada.png', t('Minha caminhada'), shareText(walk, refCode));
}

export async function shareWalkPhoto(walk, blob) {
  trackFeature('share_walk');
  return shareImageBlob(blob, 'minha-caminhada.jpg', t('Minha caminhada'), shareText(walk, myRefCode()));
}

// Card 9:16 de uma medalha conquistada: o ícone grande, o nome e o rodapé de sempre.
export async function renderMedalCard(medal, refCode = myRefCode()) {
  const canvas = document.createElement('canvas');
  canvas.width = CARD_WIDTH;
  canvas.height = CARD_HEIGHT;
  const ctx = canvas.getContext('2d');
  drawStoryBackground(ctx, CARD_WIDTH, CARD_HEIGHT, THEME);

  const size = 84;
  const y = 70;
  const hasLogo = await drawLogo(ctx, PAD_X, y, size);
  const tx = PAD_X + (hasLogo ? size + 22 : 0);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffffff';
  ctx.font = `900 46px ${FONT}`;
  setTracking(ctx, 2);
  ctx.fillText('EAFIT', tx, y + 40);
  const brandW = ctx.measureText('EAFIT').width;
  ctx.fillStyle = THEME.accent;
  ctx.fillText(' · Walk', tx + brandW, y + 40);
  setTracking(ctx, 0);

  drawPanel(ctx, PAD_X, 330, CONTENT_W, 900, 36);
  ctx.textAlign = 'center';
  ctx.font = `400 340px ${FONT}`;
  ctx.fillText(medal.icon, CARD_WIDTH / 2, 330 + 400);
  ctx.font = `800 40px ${FONT}`;
  ctx.fillStyle = THEME.accent;
  setTracking(ctx, 4);
  ctx.fillText(t('MEDALHA CONQUISTADA'), CARD_WIDTH / 2, 330 + 520);
  setTracking(ctx, 0);
  ctx.fillStyle = '#ffffff';
  fitFont(ctx, medal.title, CONTENT_W - 100, 90, 900, 40);
  ctx.fillText(medal.title, CARD_WIDTH / 2, 330 + 660);

  await drawStoryFooter(ctx, THEME, t('Caminhe com o EAFIT Walk'), refCode ? cardUrl(refCode) : '');
  return new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
}

export async function shareMedalCard(medal) {
  trackFeature('share_walk_medal');
  const refCode = myRefCode();
  const blob = await renderMedalCard(medal, refCode);
  const text = t('Conquistei a medalha "{v1}" no EAFIT Walk 🏅 Venha caminhar comigo: {link}', { v1: medal.title, link: cardUrl(refCode) });
  return shareImageBlob(blob, 'minha-medalha.png', t('Medalha conquistada'), text);
}
