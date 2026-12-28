import { useEffect, useState } from 'react';
import { useAuth } from '../../context/useAuth';
import { useToast } from '../../context/useToast';
import { t } from '../../lib/i18n';
import { fmtDate } from '../../lib/utils';
import { pendingWalks, flushPendingWalks, discardPendingWalk, WALK_PENDING_EVENT } from './pendingWalks';
import { formatKm, formatDuration } from './walks';

// Aviso das caminhadas que ainda esperam internet (pendingWalks.js).
export default function PendingWalksCard() {
  const { user } = useAuth();
  const toast = useToast();
  const [list, setList] = useState(() => pendingWalks(user.id));
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const read = () => setList(pendingWalks(user.id));
    read();
    window.addEventListener(WALK_PENDING_EVENT, read);
    return () => window.removeEventListener(WALK_PENDING_EVENT, read);
  }, [user.id]);

  if (!list.length) return null;

  async function sendNow() {
    setBusy(true);
    const sent = await flushPendingWalks(user.id);
    if (!sent) toast(t('⚠️ Ainda não foi possível enviar. A caminhada continua guardada no aparelho.'));
    setBusy(false);
  }

  return (
    <div className="walk-card" role="status">
      <span className="walk-card__label">{t('Esperando envio')}</span>
      <ul className="walk-list">
        {list.map(w => (
          <li key={w.client_id}>
            <span>
              <strong>{fmtDate(w.walk_date)}</strong>
              {` · ${formatDuration(w.duration_s)}`}
              {w.distance_m ? ` · ${formatKm(w.distance_m)} km` : ''}
              {w.rejected && ` · ${t('recusado pelo servidor')}`}
            </span>
            {w.rejected && (
              <button type="button" className="btn btn--ghost btn--sm" onClick={() => discardPendingWalk(user.id, w.client_id)}>{t('Descartar')}</button>
            )}
          </li>
        ))}
      </ul>
      <button type="button" className="btn btn--outline btn--sm" disabled={busy} onClick={sendNow}>{busy ? t('Enviando…') : t('Enviar agora')}</button>
    </div>
  );
}
