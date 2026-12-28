import { useState } from 'react';
import { useAuth } from '../../context/useAuth';
import { useToast } from '../../context/useToast';
import { useBackToClose } from '../../hooks/useBackToClose';
import { fmtDate } from '../../lib/utils';
import { t } from '../../lib/i18n';
import RouteDrawing from '../corrida/RouteDrawing';
import { formatClock } from '../corrida/runs';
import ElevationChart from './ElevationChart';
import RideShareButton from './RideShareButton';
import {
  updateRide, ridePatch, downloadRideGpx, RIDE_TYPES, rideTypeLabel, formatKm1, formatSpeed, avgSpeed, estimateKcal,
} from './rides';

function RideEditForm({ ride, onClose }) {
  const { user } = useAuth();
  const toast = useToast();
  const [title, setTitle] = useState(ride.title || '');
  const [type, setType] = useState(ride.ride_type);
  const [visibility, setVisibility] = useState(ride.visibility);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function save(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await updateRide(user.id, ride.id, ridePatch(ride, { title, type, visibility }));
      toast(t('✅ Pedal atualizado'));
      onClose();
    } catch (err) {
      console.error('updateRide:', err);
      setError(t('Não foi possível salvar. Tente de novo.'));
      setBusy(false);
    }
  }

  return (
    <form className="walk-card walk-form" onSubmit={save} aria-label={t('Editar pedal')}>
      <div className="profile-field">
        <label className="profile-field__label" htmlFor="rdTitle">{t('Nome do pedal')}</label>
        <input id="rdTitle" className="input" maxLength={80} value={title} onChange={e => setTitle(e.target.value)} />
      </div>
      <div className="bike-chips" role="group" aria-label={t('Tipo de pedal')}>
        {RIDE_TYPES.map(key => (
          <button
            key={key} type="button" aria-pressed={type === key}
            className={`btn btn--sm ${type === key ? 'btn--primary' : 'btn--outline'}`}
            onClick={() => setType(key)}
          >{rideTypeLabel(key)}</button>
        ))}
      </div>
      <label className="friends__privacy">
        <input type="checkbox" checked={visibility === 'amigos'} onChange={e => setVisibility(e.target.checked ? 'amigos' : 'privado')} />
        {t('Contar no ranking dos meus amigos')}
      </label>
      {error && <p className="walk-error" role="alert">{error}</p>}
      <button type="submit" className="btn btn--primary btn--block" disabled={busy}>{busy ? t('Salvando…') : t('Salvar alterações')}</button>
      <button type="button" className="btn btn--ghost btn--sm" onClick={onClose}>{t('Cancelar')}</button>
    </form>
  );
}

// Um pedal já salvo, aberto pela lista da aba Você: mapa, números, altimetria,
// editar, compartilhar, exportar e apagar.
export default function RideDetail({ ride, onClose, onDelete }) {
  const { user } = useAuth();
  const [editing, setEditing] = useState(false);
  useBackToClose(onClose);
  const kcal = estimateKcal(ride.distance_m, ride.duration_s, user?.user_metadata?.peso);
  const hasRoute = ride.route?.length > 0;
  const stats = [
    [`${formatKm1(ride.distance_m)} km`, t('Distância')],
    [formatClock(ride.duration_s), t('Tempo')],
    [formatSpeed(avgSpeed(ride.distance_m, ride.duration_s)), t('Média km/h')],
    [ride.max_speed_kmh ? formatSpeed(ride.max_speed_kmh) : '—', t('máxima km/h')],
    [ride.elev_gain_m == null ? '—' : `${ride.elev_gain_m} m`, t('Subida')],
    [kcal ?? '—', t('kcal (estim.)')],
  ];

  return (
    <>
      <button type="button" className="btn btn--ghost btn--sm" onClick={onClose}>{t('← Voltar aos pedais')}</button>
      <h2 className="walk-title">{ride.title || rideTypeLabel(ride.ride_type)}</h2>
      <p className="walk-card__hint">{fmtDate(ride.ride_date)} · {new Date(ride.started_at).toTimeString().slice(0, 5)} · {rideTypeLabel(ride.ride_type)}</p>
      {hasRoute
        ? <RouteDrawing route={ride.route} width={320} height={200} />
        : <p className="walk-card__hint">{t('Este pedal não tem percurso para mostrar.')}</p>}
      {[stats.slice(0, 3), stats.slice(3)].map((row, i) => (
        <div key={i} className="walk-card walk-pair bike-pair">
          {row.map(([value, label]) => <div key={label}><strong>{value}</strong><span>{label}</span></div>)}
        </div>
      ))}
      <ElevationChart profile={ride.elev_profile} />
      {editing ? <RideEditForm ride={ride} onClose={() => setEditing(false)} /> : (
        <div className="bike-detail__actions">
          <RideShareButton ride={ride} className="btn btn--primary btn--block" />
          <button type="button" className="btn btn--outline btn--block" onClick={() => setEditing(true)}>{t('Editar pedal')}</button>
          {hasRoute && <button type="button" className="btn btn--outline btn--block" onClick={() => downloadRideGpx(ride)}>{t('Exportar GPX')}</button>}
          <button type="button" className="btn btn--ghost btn--sm" onClick={onDelete}>{t('Apagar pedal')}</button>
        </div>
      )}
    </>
  );
}
