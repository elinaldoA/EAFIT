import { useEffect, useState } from 'react';
import { todayDate } from '../../data/treinoData';
import { goTo } from '../../lib/appNav';
import { fmtDate } from '../../lib/utils';
import { t, locale } from '../../lib/i18n';
import RouteDrawing from '../corrida/RouteDrawing';
import PushPrompt from '../../components/PushPrompt';
import { formatClock } from '../corrida/runs';
import { useRides } from './useRides';
import PendingRidesCard from './PendingRidesCard';
import { weekSummary, readKmGoal, formatKm1, formatSpeed, avgSpeed } from './rides';

// Inicial de cada dia no idioma do app, de segunda (01/01/2024) a domingo.
const WEEKDAY_LETTERS = Array.from({ length: 7 }, (_, i) =>
  new Date(2024, 0, 1 + i).toLocaleDateString(locale, { weekday: 'narrow' }).toUpperCase());

// Aba Início do EAFIT Bike: os km da semana contra a meta, os dias e o último pedal.
export default function BikeHomePage() {
  const { rides, error } = useRides();
  const [today, setToday] = useState(todayDate);

  // Virou a meia-noite com o app aberto: o "hoje" acompanha.
  useEffect(() => {
    const id = setInterval(() => setToday(todayDate()), 60000);
    return () => clearInterval(id);
  }, []);

  if (error && !rides) {
    return <section id="page-inicio" className="page active walk-page"><PendingRidesCard /><p className="walk-note" role="alert">{t('Não foi possível carregar seus pedais. Tente de novo em instantes.')}</p></section>;
  }
  if (!rides) return <section id="page-inicio" className="page active" aria-busy="true" />;

  const week = weekSummary(rides, today, readKmGoal());
  const max = Math.max(1, ...week.days);
  const last = rides[0];

  return (
    <section id="page-inicio" className="page active walk-page">
      <PendingRidesCard />
      <div className="walk-card">
        <span className="walk-card__label">{t('Sua semana')}</span>
        <strong className="walk-card__value">{t('{km} de {goal} km', { km: formatKm1(week.meters), goal: week.goalKm })}</strong>
        <div className="walk-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={week.pct} aria-label={t('Meta da semana')}>
          <i style={{ width: `${week.pct}%` }} />
        </div>
        <div className="walk-weeks" role="img" aria-label={t('Quilômetros em cada dia da semana')}>
          {week.days.map((meters, i) => (
            <div key={i}><i style={{ height: `${Math.max(4, Math.round((meters / max) * 64))}px` }} />{WEEKDAY_LETTERS[i]}</div>
          ))}
        </div>
      </div>

      {last ? (
        <div className="walk-card">
          <span className="walk-card__label">{t('Último pedal · {d}', { d: fmtDate(last.ride_date) })}</span>
          <RouteDrawing route={last.route} width={320} height={140} />
          <div className="walk-pair bike-pair">
            <div><strong>{formatKm1(last.distance_m)} km</strong><span>{t('Distância')}</span></div>
            <div><strong>{formatClock(last.duration_s)}</strong><span>{t('Tempo')}</span></div>
            <div><strong>{formatSpeed(avgSpeed(last.distance_m, last.duration_s))}</strong><span>{t('Média km/h')}</span></div>
          </div>
        </div>
      ) : (
        <div className="walk-card walk-empty">
          <strong>{t('Seu primeiro pedal')}</strong>
          <p>{t('Ligue o GPS e acompanhe velocidade, distância e subida.')}</p>
        </div>
      )}

      <button type="button" className="btn btn--primary btn--block" onClick={() => goTo({ tab: 'pedalar' })}>{t('Iniciar pedal')}</button>

      <PushPrompt sport="ciclismo" />
    </section>
  );
}
