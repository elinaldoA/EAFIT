import { cardKit } from '../../lib/shareCard';
import { myRefCode } from '../../lib/myRef';
import { trackFeature } from '../../lib/tracking';
import { t } from '../../lib/i18n';
import { drawFullMap, drawMapCredit } from '../corrida/runShareCard';
import { formatClock } from '../corrida/runs';
import { formatKm1, formatSpeed, avgSpeed, defaultTitle } from './rides';

// Card 9:16 de um pedal para os stories: mapa com o percurso (já sem as pontas e
// as zonas de privacidade, como é salvo), distância, média, tempo e subida.
const {
  CARD_WIDTH, CARD_HEIGHT, PAD_X, STORY_THEMES, drawStoryBackground, drawStoryScrim, drawStoryTop,
  drawStoryKicker, drawStoryTitle, drawStoryHero, drawStoryStats, drawStoryFooter,
  formatCardDate, shareImageBlob, cardUrl,
} = cardKit;

const THEME = STORY_THEMES.bike;

export function rideCardStats(ride) {
  const stats = [
    [formatSpeed(avgSpeed(ride.distance_m, ride.duration_s)), t('média km/h')],
    [formatClock(ride.duration_s), t('tempo')],
  ];
  if (ride.elev_gain_m != null) stats.push([`${ride.elev_gain_m} m`, t('subida')]);
  return stats;
}

export async function renderRideCard(ride, refCode = myRefCode()) {
  const canvas = document.createElement('canvas');
  canvas.width = CARD_WIDTH;
  canvas.height = CARD_HEIGHT;
  const ctx = canvas.getContext('2d');
  const hasRoute = Array.isArray(ride.route) && ride.route.length > 0;
  const started = new Date(ride.started_at);
  // Sem percurso o bloco de números sobe para o meio do cartão.
  const lift = hasRoute ? 0 : 420;

  drawStoryBackground(ctx, CARD_WIDTH, CARD_HEIGHT, THEME);
  let loaded = false;
  if (hasRoute) {
    const fit = { x: 110, y: 240, w: CARD_WIDTH - 220, h: CARD_HEIGHT - 1110 };
    loaded = await drawFullMap(ctx, ride, fit, { color: THEME.accent });
    drawStoryScrim(ctx, CARD_WIDTH, CARD_HEIGHT, CARD_HEIGHT - 1010);
  }
  await drawStoryTop(ctx, THEME, formatCardDate(started), { label: t('Pedal') });
  if (loaded) drawMapCredit(ctx, CARD_HEIGHT - 815);
  drawStoryKicker(ctx, THEME, t('MEU PEDAL'), CARD_HEIGHT - 760 - lift);
  drawStoryTitle(ctx, ride.title || defaultTitle(started), CARD_HEIGHT - 675 - lift);
  drawStoryHero(ctx, THEME, formatKm1(ride.distance_m), 'KM', CARD_HEIGHT - 425 - lift);
  drawStoryStats(ctx, THEME, rideCardStats(ride), CARD_HEIGHT - 385 - lift);
  await drawStoryFooter(ctx, THEME, t('Pedale com o EAFIT Bike'), refCode ? cardUrl(refCode) : '');
  return new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
}

// `prepared`: o card já desenhado antes do toque (o share nativo exige o gesto
// ainda ativo, e baixar os blocos do mapa demora).
export async function shareRideCard(ride, prepared) {
  trackFeature('share_ride');
  const refCode = myRefCode();
  const blob = prepared || await renderRideCard(ride, refCode);
  const text = `${t('Pedalei {km} km em {tempo} no EAFIT Bike.', { km: formatKm1(ride.distance_m), tempo: formatClock(ride.duration_s) })} ${cardUrl(refCode)}`;
  return shareImageBlob(blob, 'meu-pedal.png', t('Meu pedal'), text);
}
