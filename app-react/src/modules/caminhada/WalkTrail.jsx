import { t } from '../../lib/i18n';

const DAY_LETTER = () => [t('Seg'), t('Ter'), t('Qua'), t('Qui'), t('Sex'), t('Sáb'), t('Dom')];
const XS = [14, 66, 118, 170, 222, 274, 326];
const YS = [50, 36, 38, 24, 42, 50, 22];

// Curva suave por todos os pontos (S entre cada par).
const PATH = XS.map((x, i) => {
  if (i === 0) return `M${x} ${YS[0]}`;
  const mid = (XS[i - 1] + x) / 2;
  return `C${mid} ${YS[i - 1]}, ${mid} ${YS[i]}, ${x} ${YS[i]}`;
}).join(' ');

// A semana como uma trilha de 7 pontos (segunda → domingo): o trecho já
// caminhado fica cheio, o que falta tracejado. `days` vem de weekTrail().
export default function WalkTrail({ days }) {
  const todayIdx = Math.max(0, days.findIndex(d => d.state === 'today'));
  const letters = DAY_LETTER();
  const done = days.filter(d => d.state === 'done').length;
  return (
    <svg
      className="walk-trail" viewBox="0 0 340 76" role="img"
      aria-label={t('{n} de 7 dias da semana com a meta batida', { n: done })}
    >
      <path d={PATH} className="walk-trail__rest" pathLength="100" />
      <path d={PATH} className="walk-trail__done" pathLength="100" strokeDasharray={`${(todayIdx / 6) * 100} 200`} />
      {days.map((d, i) => (
        <g key={d.date}>
          {d.state === 'today'
            ? <circle cx={XS[i]} cy={YS[i]} r="9" className={`walk-trail__today${d.met ? ' walk-trail__today--met' : ''}`} />
            : <circle cx={XS[i]} cy={YS[i]} r="6.5" className={`walk-trail__dot walk-trail__dot--${d.state}`} />}
          <text x={XS[i]} y="72" textAnchor="middle" className={`walk-trail__day${d.state === 'today' ? ' walk-trail__day--today' : ''}`}>{letters[i]}</text>
        </g>
      ))}
    </svg>
  );
}
