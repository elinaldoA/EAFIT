import { useState } from 'react';
import { useAuth } from '../../context/useAuth';
import { useToast } from '../../context/useToast';
import { t } from '../../lib/i18n';
import RouteDrawing from '../corrida/RouteDrawing';
import { formatClock, isRejectedByServer } from '../corrida/runs';
import { finishRide, setLiveRide } from './liveRide';
import { saveRideOrQueue } from './pendingRides';
import { rideTypeLabel, defaultTitle, formatKm1, formatSpeed, avgSpeed, estimateKcal, MAX_AVG_MS } from './rides';
import ElevationChart from './ElevationChart';
import RideShareButton from './RideShareButton';

function Stat({ value, label }) {
  return (
    <div className="run-live__stat">
      <span className="run-live__value">{value}</span>
      <span className="run-live__label">{label}</span>
    </div>
  );
}

// Fim do pedal: resumo, nome, quem vê, salvar e compartilhar. Sem internet o pedal
// vai para a fila de envio; se o servidor recusar, continua nesta tela.
export default function RideFinish({ ride, now, onBack }) {
  const { user } = useAuth();
  const toast = useToast();
  const startedAt = new Date(ride.startedAt);
  const [title, setTitle] = useState(() => defaultTitle(startedAt));
  const [visibility, setVisibility] = useState('amigos');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  // Sem GPS não há distância medida: a pessoa digita (é o que o aviso do GPS promete).
  const manual = !(ride.meters > 0);
  const [km, setKm] = useState('');
  const typed = Number(km.trim().replace(',', '.'));
  const badKm = manual && km.trim() !== '' && !(typed >= 0 && typed <= 1000);
  const row = finishRide(ride, { now, title, visibility, zones: user?.user_metadata?.runZones });
  if (manual && !badKm && typed > 0) row.distance_m = Math.round(typed * 1000);
  // Mesmo limite do banco (rides_validate): avisa antes de o servidor recusar.
  const tooFast = manual && !badKm && row.distance_m > row.duration_s * MAX_AVG_MS;
  const kcal = estimateKcal(row.distance_m, row.duration_s, user?.user_metadata?.peso);
  const time = startedAt.toTimeString().slice(0, 5);

  async function save() {
    setError('');
    setBusy(true);
    try {
      const { pending } = await saveRideOrQueue(user.id, row);
      setLiveRide(null);
      toast(pending ? t('📶 Sem conexão: o pedal ficou guardado e sobe quando a internet voltar') : t('✅ Pedal salvo'));
    } catch (err) {
      setError(isRejectedByServer(err)
        ? t('O servidor não aceitou o pedal. Confira a distância e se ele não repete outro pedal do mesmo horário.')
        : t('Não foi possível salvar. Tente de novo: o pedal continua guardado no aparelho.'));
      setBusy(false);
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
        {manual && (
          <div className="profile-field">
            <label className="profile-field__label" htmlFor="rfKm">{t('Distância (km)')}</label>
            <input id="rfKm" className="input" inputMode="decimal" maxLength={7} value={km} onChange={e => setKm(e.target.value)} aria-invalid={badKm || tooFast} />
            <span className="walk-card__hint">{badKm ? t('Use uma distância entre 0 e 1.000 km.')
                : tooFast ? t('Essa distância é alta demais para o tempo do pedal.')
                  : t('O GPS não mediu a distância. Digite quanto você pedalou.')}</span>
          </div>
        )}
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
        <button type="button" className="btn btn--primary run-live__btn" disabled={busy || badKm || tooFast} onClick={save}>{busy ? t('Salvando…') : t('Salvar pedal')}</button>
        <RideShareButton ride={row} className="btn btn--outline run-live__btn" />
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
