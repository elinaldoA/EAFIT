import { useEffect, useMemo, useState } from 'react';
import { todayDate } from '../../data/treinoData';
import { runProfileStats } from '../corrida/runProfileStats';
import { t } from '../../lib/i18n';
import { DEFAULT_KM_GOAL, readKmGoal, writeKmGoal, fetchRides, formatKm1, RIDE_SAVED_EVENT } from './rides';

// Resumo do topo do Perfil, já em texto: km da semana contra a meta, semanas
// seguidas com pedal e km no total. Sem a lista (carregando ou sem rede), '–'.
export function useBikeProfileStats(active, user, goal) {
  const [rides, setRides] = useState(null);

  useEffect(() => {
    if (!active || !user) return undefined;
    let alive = true;
    const load = () => fetchRides(user.id)
      .then(data => { if (alive) setRides(data); })
      .catch(err => console.error('useBikeProfileStats:', err));
    load();
    window.addEventListener(RIDE_SAVED_EVENT, load);
    return () => { alive = false; window.removeEventListener(RIDE_SAVED_EVENT, load); };
  }, [active, user]);

  const pauses = user?.user_metadata?.pauses;
  return useMemo(() => {
    if (!rides) return { week: '–', streak: '–', total: '–' };
    // As contas de semana e sequência são as da corrida.
    const s = runProfileStats(rides.map(r => ({ run_date: r.ride_date, distance_m: r.distance_m })), todayDate(), pauses);
    return {
      week: `${formatKm1(s.weekMeters)}/${goal}`,
      streak: t('{v1} sem', { v1: s.streakWeeks }),
      total: formatKm1(s.totalMeters),
    };
  }, [rides, pauses, goal]);
}

// Meta de km por semana do EAFIT Bike (cartão do Perfil).
export function BikeGoalSection({ goal, onSaved }) {
  const [draft, setDraft] = useState(String(goal));
  const [error, setError] = useState('');
  function save() {
    if (!writeKmGoal(draft)) return setError(t('Use uma meta entre 5 e 1.000 km.'));
    setError('');
    const next = readKmGoal();
    setDraft(String(next));
    onSaved(next);
  }
  return (
    <>
      <div className="profile-field">
        <label className="profile-field__label" htmlFor="bikeProfileGoal">{t('Km por semana')}</label>
        <input
          type="number" id="bikeProfileGoal" inputMode="numeric" className="input input--sm run-num"
          placeholder={String(DEFAULT_KM_GOAL)} min="5" max="1000" step="5"
          value={draft} onChange={e => setDraft(e.target.value)} aria-describedby="bikeProfileGoalHint"
        />
        <p className="profile-field__hint" id="bikeProfileGoalHint" role={error ? 'alert' : undefined}>
          {error || t('Padrão: {n} km por semana.', { n: DEFAULT_KM_GOAL })}
        </p>
      </div>
      <button type="button" className="btn btn--primary btn--full" onClick={save}>{t('Salvar meta')}</button>
    </>
  );
}
