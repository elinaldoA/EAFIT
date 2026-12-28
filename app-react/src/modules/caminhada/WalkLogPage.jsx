import { useState } from 'react';
import { useAuth } from '../../context/useAuth';
import { useToast } from '../../context/useToast';
import { todayDate } from '../../data/treinoData';
import { goTo } from '../../lib/appNav';
import { t } from '../../lib/i18n';
import { isNative } from '../../lib/native';
import { manualWalk, addDays } from './walks';
import { saveWalkOrQueue } from './pendingWalks';
import { isRejectedByServer } from '../corrida/runs';
import { setLiveWalk, startWalk, getLiveWalk } from './liveWalk';
import { usePermissionPrimer } from '../../hooks/usePermissionPrimer';
import { geoSupported } from '../corrida/useGeoTracker';
import { useWalks } from './useWalks';
import WalkRoutes from './WalkRoutes';

const DURATIONS = [15, 30, 45, 60];

function Chips({ label, id, options, value, onChange }) {
  return (
    <div className="profile-field">
      <span className="profile-field__label" id={id}>{label}</span>
      <div className="run-chips" role="group" aria-labelledby={id}>
        {options.map(o => (
          <button
            key={o.key} type="button" aria-pressed={value === o.key}
            className={`run-chip${value === o.key ? ' run-chip--on' : ''}`} onClick={() => onChange(o.key)}
          >{o.label}</button>
        ))}
      </div>
    </div>
  );
}

// Aba Caminhar: começa uma caminhada ao vivo (GPS e passos, LiveWalkHost.jsx) ou
// registra à mão uma que já aconteceu.
export default function WalkLogPage() {
  const { user } = useAuth();
  const { walks } = useWalks();
  const toast = useToast();
  const { ensure, primer } = usePermissionPrimer();
  const [when, setWhen] = useState('hoje');
  const [otherDate, setOtherDate] = useState('');
  const [dur, setDur] = useState(30);
  const [otherMin, setOtherMin] = useState('');
  const [km, setKm] = useState('');
  const [steps, setSteps] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    const today = todayDate();
    const date = when === 'hoje' ? today : when === 'ontem' ? addDays(today, -1) : otherDate;
    if (date > today) return setError(t('A data não pode ser no futuro.'));
    const { walk, error: invalid } = manualWalk({ date, minutes: dur === 'outro' ? otherMin : dur, km, steps, notes });
    if (invalid) return setError(invalid);
    setError('');
    setBusy(true);
    try {
      const { pending } = await saveWalkOrQueue(user.id, walk);
      toast(pending ? t('📶 Sem conexão: a caminhada ficou guardada e sobe quando a internet voltar') : t('Caminhada salva'));
      setKm(''); setSteps(''); setNotes(''); setOtherMin('');
      goTo({ tab: 'inicio' });
    } catch (err) {
      console.error('saveWalk:', err);
      setError(isRejectedByServer(err)
        ? t('O servidor não aceitou a caminhada. Confira a duração e a distância.')
        : t('Não foi possível salvar. Verifique a conexão e tente de novo.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section id="page-caminhar" className="page active walk-page">
      {primer}
      <div className="walk-card walk-live-start">
        <strong>{t('Caminhar agora')}</strong>
        <span className="walk-card__hint">{geoSupported() ? t('O GPS mede a distância e o sensor do aparelho conta os passos. Mantenha o app aberto.') : (isNative() ? t('Não foi possível usar o GPS do aparelho: o tempo conta e você informa a distância no fim.') : t('Este aparelho não tem GPS no navegador: o tempo conta e você informa a distância no fim.'))}</span>
        <button type="button" className="btn btn--primary btn--block" onClick={async () => { await ensure(['location', 'activity']); if (!getLiveWalk()) setLiveWalk(startWalk()); }}>{t('Iniciar caminhada')}</button>
      </div>
      <WalkRoutes walks={walks} />
      <h2 className="walk-title">{t('Registrar caminhada')}</h2>
      <form className="walk-form" onSubmit={submit} noValidate>
        <Chips
          id="walkWhen" label={t('Quando')} value={when} onChange={setWhen}
          options={[{ key: 'hoje', label: t('Hoje') }, { key: 'ontem', label: t('Ontem') }, { key: 'outra', label: t('Outra data') }]}
        />
        {when === 'outra' && (
          <div className="profile-field">
            <label className="profile-field__label" htmlFor="walkDate">{t('Data')}</label>
            <input id="walkDate" type="date" className="input" value={otherDate} max={todayDate()} onChange={e => setOtherDate(e.target.value)} />
          </div>
        )}
        <Chips
          id="walkDur" label={t('Duração')} value={dur} onChange={setDur}
          options={[...DURATIONS.map(m => ({ key: m, label: `${m} min` })), { key: 'outro', label: t('Outro') }]}
        />
        {dur === 'outro' && (
          <div className="profile-field">
            <label className="profile-field__label" htmlFor="walkMin">{t('Minutos')}</label>
            <input id="walkMin" className="input" inputMode="numeric" value={otherMin} onChange={e => setOtherMin(e.target.value)} />
          </div>
        )}
        <div className="profile-field">
          <label className="profile-field__label" htmlFor="walkKm">{t('Distância em km (opcional)')}</label>
          <input id="walkKm" className="input" inputMode="decimal" placeholder="3,5" value={km} onChange={e => setKm(e.target.value)} />
        </div>
        <div className="profile-field">
          <label className="profile-field__label" htmlFor="walkSteps">{t('Passos (opcional)')}</label>
          <input id="walkSteps" className="input" inputMode="numeric" placeholder="4500" value={steps} onChange={e => setSteps(e.target.value)} />
          <span className="profile-field__hint">{t('Sem os passos, calculamos pela distância.')}</span>
        </div>
        <div className="profile-field">
          <label className="profile-field__label" htmlFor="walkNotes">{t('Notas')}</label>
          <input id="walkNotes" className="input" maxLength={500} value={notes} onChange={e => setNotes(e.target.value)} />
        </div>
        {error && <p className="walk-error" role="alert">{error}</p>}
        <button type="submit" className="btn btn--primary btn--block" disabled={busy}>{busy ? t('Salvando…') : t('Salvar caminhada')}</button>
      </form>
    </section>
  );
}
