import { useState } from 'react';
import { t } from '../../lib/i18n';
import { usePermissionPrimer } from '../../hooks/usePermissionPrimer';
import { readPref, writePref } from '../corrida/runPrefs';
import { setLiveRide, startRide, getLiveRide } from './liveRide';
import { RIDE_TYPES, rideTypeLabel, RIDE_TYPE_KEY, RIDE_VOICE_KEY, RIDE_AUTOPAUSE_KEY } from './rides';

function readType() {
  try {
    const v = localStorage.getItem(RIDE_TYPE_KEY);
    return RIDE_TYPES.includes(v) ? v : 'estrada';
  } catch { return 'estrada'; }
}

function Toggle({ label, on, onChange }) {
  return (
    <label className="bike-toggle">
      <span>{label}</span>
      <input type="checkbox" checked={on} onChange={e => onChange(e.target.checked)} />
    </label>
  );
}

// Aba Pedalar: tipo de pedal, voz e pausa automática, e o botão de iniciar.
export default function BikeRidePage() {
  const { ensure, primer } = usePermissionPrimer();
  const [type, setType] = useState(readType);
  const [voice, setVoice] = useState(() => readPref(RIDE_VOICE_KEY));
  const [autoPause, setAutoPause] = useState(() => readPref(RIDE_AUTOPAUSE_KEY));

  const choose = next => {
    setType(next);
    try { localStorage.setItem(RIDE_TYPE_KEY, next); } catch { /* sem storage */ }
  };
  // Explica a localização antes do pedido do sistema.
  const start = async () => {
    await ensure(['location']);
    if (!getLiveRide()) setLiveRide(startRide({ type }));
  };

  return (
    <section id="page-pedalar" className="page active walk-page">
      {primer}
      <h2 className="walk-title">{t('Pedalar')}</h2>
      <div className="walk-card">
        <span className="walk-card__label">{t('Tipo de pedal')}</span>
        <div className="bike-chips" role="group" aria-label={t('Tipo de pedal')}>
          {RIDE_TYPES.map(key => (
            <button
              key={key} type="button" aria-pressed={type === key}
              className={`btn btn--sm ${type === key ? 'btn--primary' : 'btn--outline'}`}
              onClick={() => choose(key)}
            >{rideTypeLabel(key)}</button>
          ))}
        </div>
      </div>
      <div className="walk-card">
        <Toggle label={t('Voz a cada 5 km')} on={voice} onChange={v => { setVoice(v); writePref(RIDE_VOICE_KEY, v); }} />
        <Toggle label={t('Pausa automática')} on={autoPause} onChange={v => { setAutoPause(v); writePref(RIDE_AUTOPAUSE_KEY, v); }} />
      </div>
      <button type="button" className="btn btn--primary btn--block bike-start" onClick={start}>{t('Iniciar')}</button>
      <p className="walk-card__hint">{t('O GPS liga quando o pedal começa. Prenda o celular com segurança e não mexa nele pedalando.')}</p>
    </section>
  );
}
