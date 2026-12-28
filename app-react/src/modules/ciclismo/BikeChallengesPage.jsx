import { useEffect, useState } from 'react';
import { todayDate } from '../../data/treinoData';
import { t, locale } from '../../lib/i18n';
import { useRides } from './useRides';
import BikeCommunityChallenges from './BikeCommunityChallenges';
import { fetchRideFriendsWeek, inPeriod, totals, formatKm1, MONTH_KM_GOAL, MONTH_ELEV_GOAL } from './rides';

const TABS = () => [['meus', t('Meus')], ['amigos', t('Amigos')]];

function Goal({ title, detail, pct }) {
  return (
    <div className="walk-card">
      <strong>{title}</strong>
      <span className="walk-card__hint">{detail}</span>
      <div className="walk-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label={title}>
        <i style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

function FriendsWeek() {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    let alive = true;
    fetchRideFriendsWeek()
      .then(data => { if (alive) setRows(data); })
      .catch(err => { console.error('ride_friends_week:', err); if (alive) setError(true); });
    return () => { alive = false; };
  }, []);

  if (error) return <p className="walk-note" role="alert">{t('Não foi possível carregar o ranking. Tente de novo em instantes.')}</p>;
  if (!rows) return <div aria-busy="true" />;
  return (
    <div className="walk-card">
      <span className="walk-card__label">{t('Ranking da semana · amigos')}</span>
      <ul className="walk-list bike-rank">
        {rows.map((r, i) => (
          <li key={i}>
            <div><strong>{r.rank}º {r.isMe ? t('Você') : r.name}</strong></div>
            <span>{formatKm1(r.meters)} km</span>
          </li>
        ))}
      </ul>
      {rows.length <= 1 && <span className="walk-card__hint">{t('Adicione amigos no Perfil para disputar o ranking.')}</span>}
    </div>
  );
}

// Aba Desafios: as metas do mês (contadas pelos seus pedais) e o ranking de km da semana.
export default function BikeChallengesPage() {
  const { rides, error } = useRides();
  const [tab, setTab] = useState('meus');

  let content;
  if (tab === 'amigos') content = <FriendsWeek />;
  else if (error && !rides) content = <p className="walk-note" role="alert">{t('Não foi possível carregar seus pedais. Tente de novo em instantes.')}</p>;
  else if (!rides) content = <div aria-busy="true" />;
  else {
    const month = totals(inPeriod(rides, 'mes', todayDate()));
    content = (
      <>
        <Goal
          title={t('{n} km no mês', { n: MONTH_KM_GOAL })}
          detail={t('{km} de {goal} km', { km: formatKm1(month.meters), goal: MONTH_KM_GOAL })}
          pct={Math.min(100, Math.round((month.meters / (MONTH_KM_GOAL * 1000)) * 100))}
        />
        <Goal
          title={t('Subir {n} m no mês', { n: MONTH_ELEV_GOAL.toLocaleString(locale) })}
          detail={t('{v} de {goal} m', { v: month.gain.toLocaleString(locale), goal: MONTH_ELEV_GOAL.toLocaleString(locale) })}
          pct={Math.min(100, Math.round((month.gain / MONTH_ELEV_GOAL) * 100))}
        />
      </>
    );
  }

  return (
    <section id="page-desafios" className="page active walk-page">
      <h2 className="walk-title">{t('Desafios')}</h2>
      <div className="bike-chips" role="group" aria-label={t('Desafios')}>
        {TABS().map(([key, label]) => (
          <button
            key={key} type="button" aria-pressed={tab === key}
            className={`btn btn--sm ${tab === key ? 'btn--primary' : 'btn--outline'}`}
            onClick={() => setTab(key)}
          >{label}</button>
        ))}
      </div>
      {tab === 'meus' && <BikeCommunityChallenges />}
      {content}
    </section>
  );
}
