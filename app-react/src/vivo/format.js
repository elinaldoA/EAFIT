// Mesmas contas de formatClock/formatKm (modules/corrida/runs.js), sem trazer
// para esta página o cliente do banco que aquele arquivo importa.
import { decimal } from '../lib/i18n';

export function formatClock(totalSeconds) {
  const s = Math.max(0, Math.floor(totalSeconds || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
}

export const formatKm = meters => decimal((Math.max(0, meters || 0) / 1000).toFixed(2));
