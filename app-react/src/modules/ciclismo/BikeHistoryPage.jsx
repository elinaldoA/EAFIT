import { useState } from 'react';
import { useAuth } from '../../context/useAuth';
import { useToast } from '../../context/useToast';
import { todayDate } from '../../data/treinoData';
import { fmtDate } from '../../lib/utils';
import { useDeferredRemoval } from '../../lib/useDeferredRemoval';
import { t } from '../../lib/i18n';
import PrivacyZones from '../corrida/PrivacyZones';
import { formatClock } from '../corrida/runs';
import { useRides } from './useRides';
import {
  deleteRide, applyZonesToRides, RIDE_SAVED_EVENT, inPeriod, totals, records, rideTypeLabel, formatKm1, formatSpeed, avgSpeed,
} from './rides';
import RideDetail from './RideDetail';

const PERIODS = () => [['semana', t('Semana')], ['mes', t('Mês')], ['ano', t('Ano')]];

// Aba Você: totais do período, recordes e a lista de pedais (apagar com 6 s para desfazer).
export default function BikeHistoryPage() {
  const { user } = useAuth();
  const toast = useToast();
  const { rides: all, error } = useRides();
  const removal = useDeferredRemoval();
  const [period, setPeriod] = useState('mes');
  const [openId, setOpenId] = useState(null);

  function remove(r) {
    removal.schedule(r.id, async () => {
      try { await deleteRide(user.id, r.id); } catch (err) {
        console.error('deleteRide:', err);
        toast(t('Não foi possível apagar. Tente de novo.'));
      }
    });
    toast(t('Pedal apagado'), 6000, { action: { label: t('Desfazer'), onClick: () => removal.undo(r.id) } });
  }

  if (error && !all) return <section id="page-voce" className="page active"><p className="walk-note" role="alert">{t('Não foi possível carregar seus pedais. Tente de novo em instantes.')}</p></section>;
  if (!all) return <section id="page-voce" className="page active" aria-busy="true" />;

  const rides = all.filter(r => !removal.hidden.has(r.id));
  const sum = totals(inPeriod(rides, period, todayDate()));
  const best = records(rides);
  const open = rides.find(r => r.id === openId);

  if (open) {
    return (
      <section id="page-voce" className="page active walk-page">
        <RideDetail ride={open} onClose={() => setOpenId(null)} onDelete={() => { setOpenId(null); remove(open); }} />
      </section>
    );
  }

  return (
    <section id="page-voce" className="page active walk-page">
      <h2 className="walk-title">{t('Você')}</h2>
      <div className="bike-chips" role="group" aria-label={t('Período')}>
        {PERIODS().map(([key, label]) => (
          <button
            key={key} type="button" aria-pressed={period === key}
            className={`btn btn--sm ${period === key ? 'btn--primary' : 'btn--outline'}`}
            onClick={() => setPeriod(key)}
          >{label}</button>
        ))}
      </div>
      <div className="walk-card walk-pair bike-pair">
        <div><strong>{formatKm1(sum.meters)} km</strong><span>{t('Distância')}</span></div>
        <div><strong>{formatClock(sum.seconds)}</strong><span>{t('Tempo')}</span></div>
        <div><strong>{sum.gain} m</strong><span>{t('Subida')}</span></div>
      </div>
      {rides.length === 0 ? (
        <div className="walk-card walk-empty">
          <strong>{t('Nada por aqui ainda')}</strong>
          <p>{t('Seus pedais aparecem aqui, com totais e recordes.')}</p>
        </div>
      ) : (
        <div className="walk-card">
          <span className="walk-card__label">{t('Recordes')}</span>
          <div className="walk-pair bike-pair">
            <div><strong>{formatKm1(best.meters)} km</strong><span>{t('Maior pedal')}</span></div>
            <div><strong>{best.avgKmh ? formatSpeed(best.avgKmh) : '—'}</strong><span>{t('Melhor média km/h')}</span></div>
            <div><strong>{best.gain ? `${best.gain} m` : '—'}</strong><span>{t('Maior subida')}</span></div>
          </div>
        </div>
      )}
      <PrivacyZones
        apply={applyZonesToRides} savedEvent={RIDE_SAVED_EVENT} noun="pedais"
        hint={t('O percurso nunca aparece no mapa perto destes lugares, além dos 200 m do começo e do fim de todo pedal. Vale também para os pedais já salvos.')}
      />
      {rides.length > 0 && (
        <div className="walk-card">
          <span className="walk-card__label">{t('Pedais')}</span>
          <ul className="walk-list">
            {rides.slice(0, 30).map(r => (
              <li key={r.id}>
                <button type="button" className="bike-open" onClick={() => setOpenId(r.id)}>
                  <strong>{r.title || rideTypeLabel(r.ride_type)}</strong>
                  <span>{[fmtDate(r.ride_date), `${formatKm1(r.distance_m)} km`, formatClock(r.duration_s), `${formatSpeed(avgSpeed(r.distance_m, r.duration_s))} km/h`].join(' · ')}</span>
                </button>
                <div className="walk-list__actions">
                  <button type="button" className="btn btn--ghost btn--sm" onClick={() => remove(r)} aria-label={t('Apagar pedal de {d}', { d: fmtDate(r.ride_date) })}>{t('Apagar')}</button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
