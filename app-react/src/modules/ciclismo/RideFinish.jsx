import { useState } from 'react';
import { useAuth } from '../../context/useAuth';
import { useToast } from '../../context/useToast';
import { t } from '../../lib/i18n';
import RouteDrawing from '../corrida/RouteDrawing';
import { formatClock } from '../corrida/runs';
import { finishRide, setLiveRide } from './liveRide';
import { saveRide, rideTypeLabel, defaultTitle, formatKm1, formatSpeed, avgSpeed, estimateKcal } from './rides';
import ElevationChart from './ElevationChart';

function Stat({ value, label }) {
  return (
    <div className="run-live__stat">
      <span className="run-live__value">{value}</span>
      <span className="run-live__label">{label}</span>
    </div>
  );
}

// Fim do pedal: resumo, nome, quem vê, salvar e compartilhar. Se salvar falhar,
// o pedal continua guardado no aparelho.
export default function RideFinish({ ride, now, onBack }) {
  const { user } = useAuth();
  const toast = useToast();
  const startedAt = new Date(ride.startedAt);
  const [title, setTitle] = useState(() => defaultTitle(startedAt));
  const [visibility, setVisibility] = useState('amigos');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const row = finishRide(ride, { now, title, visibility, zones: user?.user_metadata?.runZones });
  const kcal = estimateKcal(row.distance_m, row.duration_s, user?.user_metadata?.peso);
  const time = startedAt.toTimeString().slice(0, 5);

  async function save() {
    setError('');
    setBusy(true);
    try {
      await saveRide(user.id, row);
      setLiveRide(null);
      toast(t('✅ Pedal salvo'));
    } catch (err) {
      console.error('saveRide:', err);
      setError(t('Não foi possível salvar. Verifique a conexão e tente de novo: o pedal continua guardado no aparelho.'));
      setBusy(false);
    }
  }

  async function share() {
    const text = t('Pedalei {km} km em {tempo} no EAFIT Bike.', { km: formatKm1(row.distance_m), tempo: formatClock(row.duration_s) });
    try {
      if (navigator.share) await navigator.share({ text });
      else {
        await navigator.clipboard.writeText(text);
        toast(t('Texto copiado'));
      }
    } catch (err) {
      if (err?.name !== 'AbortError') toast(t('Não foi possível compartilhar.'));
    }
  }

  return (
    <div className="run-live run-live--finish bike-live" role="dialog" aria-modal="true" aria-label={t('Finalizar pedal')}>
      <div className="run-live__top"><span className="run-live__brand">EAFIT · Bike</span></div>
      <h2 className="run-live__title">{t('Fim do pedal')}</h2>
      <p className="run-live__extra">{rideTypeLabel(ride.type)} · {time}</p>
      {row.route.length > 0 && (
        <div className="run-live__route-preview">
          <RouteDrawing route={row.route} width={320} height={150} />
          <span className="walk-card__hint">{t('Os 200 m do começo e do fim ficam de fora, para não mostrar onde você mora.')}</span>
        </div>
      )}
      <div className="run-live__stats">
        <Stat value={formatKm1(row.distance_m)} label={t('km')} />
        <Stat value={formatClock(row.duration_s)} label={t('tempo')} />
        <Stat value={formatSpeed(avgSpeed(row.distance_m, row.duration_s))} label={t('média km/h')} />
        <Stat value={row.max_speed_kmh ? formatSpeed(row.max_speed_kmh) : '—'} label={t('máxima km/h')} />
        <Stat value={row.elev_gain_m == null ? '—' : `${row.elev_gain_m} m`} label={t('subida')} />
        <Stat value={kcal ?? '—'} label={t('kcal (estim.)')} />
      </div>
      {kcal == null && <span className="walk-card__hint">{t('Informe seu peso no Perfil para estimar as calorias.')}</span>}
      <ElevationChart profile={row.elev_profile} />
      <div className="walk-form">
        <div className="profile-field">
          <label className="profile-field__label" htmlFor="rfTitle">{t('Nome do pedal')}</label>
          <input id="rfTitle" className="input" maxLength={80} value={title} onChange={e => setTitle(e.target.value)} />
        </div>
        <label className="friends__privacy">
          <input type="checkbox" checked={visibility === 'amigos'} onChange={e => setVisibility(e.target.checked ? 'amigos' : 'privado')} />
          {t('Contar no ranking dos meus amigos')}
        </label>
        {error && <p className="walk-error" role="alert">{error}</p>}
      </div>
      <div className="run-live__actions">
        <button type="button" className="btn btn--primary run-live__btn" disabled={busy} onClick={save}>{busy ? t('Salvando…') : t('Salvar pedal')}</button>
        <button type="button" className="btn btn--outline run-live__btn" onClick={share}>{t('📤 Compartilhar')}</button>
      </div>
      <button type="button" className="btn btn--ghost btn--sm" onClick={onBack}>{t('Voltar')}</button>
      {confirmDiscard ? (
        <div className="run-live__extra">
          <span>{t('Descartar este pedal?')}</span>
          <button type="button" className="btn btn--outline btn--sm" onClick={() => setLiveRide(null)}>{t('Descartar')}</button>
          <button type="button" className="btn btn--ghost btn--sm" onClick={() => setConfirmDiscard(false)}>{t('Cancelar')}</button>
        </div>
      ) : (
        <button type="button" className="btn btn--ghost btn--sm" onClick={() => setConfirmDiscard(true)}>{t('Descartar pedal')}</button>
      )}
    </div>
  );
}
