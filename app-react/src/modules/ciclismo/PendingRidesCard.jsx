import { useEffect, useState } from 'react';
import { useAuth } from '../../context/useAuth';
import { useToast } from '../../context/useToast';
import { t } from '../../lib/i18n';
import { pendingRides, flushPendingRides, discardPendingRide, RIDE_PENDING_EVENT } from './pendingRides';
import { formatKm1 } from './rides';

// Aviso dos pedais que ainda esperam internet (pendingRides.js).
export default function PendingRidesCard() {
  const { user } = useAuth();
  const toast = useToast();
  const [list, setList] = useState(() => pendingRides(user.id));
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const read = () => setList(pendingRides(user.id));
    read();
    window.addEventListener(RIDE_PENDING_EVENT, read);
    return () => window.removeEventListener(RIDE_PENDING_EVENT, read);
  }, [user.id]);

  if (!list.length) return null;

  async function sendNow() {
    setBusy(true);
    const sent = await flushPendingRides(user.id);
    if (!sent) toast(t('⚠️ Ainda não foi possível enviar. O pedal continua guardado no aparelho.'));
    setBusy(false);
  }

  return (
    <div className="walk-card" role="status">
      <span className="walk-card__label">{t('Esperando envio')}</span>
      <ul className="walk-list">
        {list.map(r => (
          <li key={r.client_id}>
            <span>
              <strong>{r.title}</strong>
              {` · ${formatKm1(r.distance_m)} km`}
              {r.rejected && ` · ${t('recusado pelo servidor')}`}
            </span>
            {r.rejected && (
              <button type="button" className="btn btn--ghost btn--sm" onClick={() => discardPendingRide(user.id, r.client_id)}>{t('Descartar')}</button>
            )}
          </li>
        ))}
      </ul>
      <button type="button" className="btn btn--outline btn--sm" disabled={busy} onClick={sendNow}>{busy ? t('Enviando…') : t('Enviar agora')}</button>
    </div>
  );
}
