import { cardKit } from '../../lib/shareCard';
import { myRefCode } from '../../lib/myRef';
import { trackFeature } from '../../lib/tracking';
import { t } from '../../lib/i18n';
import { formatDuration, formatKm, formatSteps, walkSteps } from './walks';
import { projectRoute } from '../corrida/route';

// Card 9:16 de uma caminhada para os stories e o status: passos em destaque,
// distância e tempo, com a marca EAFIT · Walk e o rodapé de sempre. Com percurso
// gravado, leva o desenho dele (sem mapa de fundo) abaixo dos números.
const {
  CARD_WIDTH, CARD_HEIGHT, PAD_X, CONTENT_W, FONT, ORANGE_LIGHT, MUTED,
  drawBackground, drawPanel, drawStatBox, drawFooter, drawLogo, setTracking, fitFont,
  shareImageBlob, cardUrl, formatCardDate,
} = cardKit;

export async function renderWalkCard(walk, refCode = myRefCode()) {
  const canvas = document.createElement('canvas');
  canvas.width = CARD_WIDTH;
  canvas.height = CARD_HEIGHT;
  const ctx = canvas.getContext('2d');
  drawBackground(ctx, CARD_WIDTH, CARD_HEIGHT);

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
  ctx.fillStyle = ORANGE_LIGHT;
  ctx.fillText(' · Walk', tx + brandW, y + 40);
  setTracking(ctx, 0);
  ctx.font = `600 24px ${FONT}`;
  ctx.fillStyle = MUTED;
  ctx.fillText(t('Caminhada'), tx, y + 74);
  ctx.textAlign = 'right';
  ctx.font = `700 26px ${FONT}`;
  setTracking(ctx, 2);
  ctx.fillText(formatCardDate(new Date(`${walk.walk_date}T12:00:00`)).toUpperCase(), CARD_WIDTH - PAD_X, y + 44);
  setTracking(ctx, 0);

  const steps = formatSteps(walkSteps(walk));
  drawPanel(ctx, PAD_X, 330, CONTENT_W, 640, 36);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  fitFont(ctx, steps, CONTENT_W - 80, 300, 900, 120);
  ctx.fillText(steps, CARD_WIDTH / 2, 330 + 360);
  ctx.font = `800 46px ${FONT}`;
  ctx.fillStyle = ORANGE_LIGHT;
  setTracking(ctx, 4);
  ctx.fillText(t('PASSOS'), CARD_WIDTH / 2, 330 + 450);
  setTracking(ctx, 0);
  if (walk.steps == null) {
    ctx.font = `600 28px ${FONT}`;
    ctx.fillStyle = MUTED;
    ctx.fillText(t('estimados pela distância'), CARD_WIDTH / 2, 330 + 510);
  }

  const gap = 22;
  const boxW = (CONTENT_W - gap) / 2;
  const boxY = 330 + 640 + 40;
  [
    [`${formatKm(walk.distance_m)} km`, t('distância')],
    [formatDuration(walk.duration_s), t('tempo')],
  ].forEach(([value, label], i) => drawStatBox(ctx, PAD_X + i * (boxW + gap), boxY, boxW, 220, value, label, undefined, { maxSize: 84, padX: 30, labelSize: 27 }));

  const shape = walk.route?.length ? projectRoute(walk.route, CONTENT_W - 80, 360, 20) : null;
  if (shape) {
    const top = boxY + 220 + 34;
    drawPanel(ctx, PAD_X, top, CONTENT_W, 400, 36);
    ctx.save();
    ctx.translate(PAD_X + 40, top + 20);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    shape.paths.forEach(d => {
      const path = new Path2D(d);
      ctx.strokeStyle = 'rgba(0,0,0,.55)'; ctx.lineWidth = 14; ctx.stroke(path);
      ctx.strokeStyle = ORANGE_LIGHT; ctx.lineWidth = 8; ctx.stroke(path);
    });
    ctx.fillStyle = '#22c55e';
    ctx.beginPath(); ctx.arc(shape.start[0], shape.start[1], 11, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ef4444';
    ctx.beginPath(); ctx.arc(shape.end[0], shape.end[1], 11, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  await drawFooter(ctx, CARD_HEIGHT - 214, t('Caminhe com o EAFIT Walk'), refCode ? cardUrl(refCode) : '');
  return new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
}

export async function shareWalkCard(walk, prepared) {
  trackFeature('share_walk');
  const refCode = myRefCode();
  const blob = (await prepared) || await renderWalkCard(walk, refCode);
  const text = t('Caminhei {km} km em {tempo} no EAFIT Walk 🚶 Venha caminhar comigo: {link}', { km: formatKm(walk.distance_m), tempo: formatDuration(walk.duration_s), link: cardUrl(refCode) });
  return shareImageBlob(blob, 'minha-caminhada.png', t('Minha caminhada'), text);
}

// Card 9:16 de uma medalha conquistada: o ícone grande, o nome e o rodapé de sempre.
export async function renderMedalCard(medal, refCode = myRefCode()) {
  const canvas = document.createElement('canvas');
  canvas.width = CARD_WIDTH;
  canvas.height = CARD_HEIGHT;
  const ctx = canvas.getContext('2d');
  drawBackground(ctx, CARD_WIDTH, CARD_HEIGHT);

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
  ctx.fillStyle = ORANGE_LIGHT;
  ctx.fillText(' · Walk', tx + brandW, y + 40);
  setTracking(ctx, 0);

  drawPanel(ctx, PAD_X, 330, CONTENT_W, 900, 36);
  ctx.textAlign = 'center';
  ctx.font = `400 340px ${FONT}`;
  ctx.fillText(medal.icon, CARD_WIDTH / 2, 330 + 400);
  ctx.font = `800 40px ${FONT}`;
  ctx.fillStyle = ORANGE_LIGHT;
  setTracking(ctx, 4);
  ctx.fillText(t('MEDALHA CONQUISTADA'), CARD_WIDTH / 2, 330 + 520);
  setTracking(ctx, 0);
  ctx.fillStyle = '#ffffff';
  fitFont(ctx, medal.title, CONTENT_W - 100, 90, 900, 40);
  ctx.fillText(medal.title, CARD_WIDTH / 2, 330 + 660);

  await drawFooter(ctx, CARD_HEIGHT - 214, t('Caminhe com o EAFIT Walk'), refCode ? cardUrl(refCode) : '');
  return new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
}

export async function shareMedalCard(medal) {
  trackFeature('share_walk_medal');
  const refCode = myRefCode();
  const blob = await renderMedalCard(medal, refCode);
  const text = t('Conquistei a medalha "{v1}" no EAFIT Walk 🏅 Venha caminhar comigo: {link}', { v1: medal.title, link: cardUrl(refCode) });
  return shareImageBlob(blob, 'minha-medalha.png', t('Medalha conquistada'), text);
}
