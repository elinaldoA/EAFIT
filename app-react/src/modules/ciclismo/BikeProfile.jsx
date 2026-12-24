import { useState } from 'react';
import { t } from '../../lib/i18n';
import { DEFAULT_KM_GOAL, readKmGoal, writeKmGoal } from './rides';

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
