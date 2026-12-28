import { useEffect, useRef, useState } from 'react';
import { useToast } from '../../context/useToast';
import { t } from '../../lib/i18n';
import { renderRideCard, shareRideCard } from './rideShareCard';

// Botão "Compartilhar" de um pedal: a imagem é desenhada antes do toque e
// redesenhada quando o pedal muda (ex.: o nome, enquanto é digitado).
export default function RideShareButton({ ride, className }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const prepared = useRef(null);
  const latest = useRef(ride);
  latest.current = ride;

  useEffect(() => {
    let alive = true;
    prepared.current = null;
    const id = setTimeout(() => {
      renderRideCard(latest.current)
        .then(blob => { if (alive) prepared.current = blob; })
        .catch(err => console.error('renderRideCard:', err));
    }, 400);
    return () => { alive = false; clearTimeout(id); };
  }, [ride.title, ride.distance_m, ride.duration_s, ride.started_at]);

  async function share() {
    setBusy(true);
    try {
      const result = await shareRideCard(latest.current, prepared.current);
      if (result === 'downloaded') toast(t('🖼️ Imagem baixada'));
    } catch (err) {
      if (err?.name !== 'AbortError') {
        console.error('shareRideCard:', err);
        toast(t('⚠️ Não foi possível gerar a imagem'));
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <button type="button" className={className} disabled={busy} onClick={share}>
      {busy ? t('Gerando imagem…') : t('📤 Compartilhar')}
    </button>
  );
}
