import { t } from '../../lib/i18n';

const W = 320;
const H = 72;

// Perfil de altitude do pedal: [[metros, altitude], ...]. Some com poucos pontos.
export default function ElevationChart({ profile }) {
  if (!Array.isArray(profile) || profile.length < 3) return null;
  const xs = profile.map(p => p[0]);
  const ys = profile.map(p => p[1]);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const spanX = Math.max(1, xs.at(-1) - xs[0]);
  // Vão mínimo de 20 m: pedal no plano não vira serra por causa do ruído.
  const spanY = Math.max(20, maxY - minY);
  const line = profile
    .map(([x, y], i) => `${i ? 'L' : 'M'}${(((x - xs[0]) / spanX) * W).toFixed(1)} ${(H - 4 - ((y - minY) / spanY) * (H - 8)).toFixed(1)}`)
    .join('');
  return (
    <figure className="bike-elev">
      <figcaption className="walk-card__label">{t('Altimetria')}</figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={t('Altitude entre {min} m e {max} m', { min: minY, max: maxY })}>
        <path className="bike-elev__area" d={`${line}L${W} ${H}L0 ${H}Z`} />
        <path className="bike-elev__line" d={line} />
      </svg>
    </figure>
  );
}
