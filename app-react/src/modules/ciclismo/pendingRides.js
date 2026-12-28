import { isRejectedByServer } from '../corrida/runs';
import { applyZones } from '../corrida/route';
import { saveRide } from './rides';

// Fila de envio do EAFIT Bike: pedal salvo sem internet fica no aparelho, em nome
// do dono, e sobe sozinho depois. O client_id evita pedal repetido no servidor.

const KEY = 'eafit_rides_pending';
export const RIDE_PENDING_EVENT = 'eafit:ride-pending';

function readAll() {
  try {
    const all = JSON.parse(localStorage.getItem(KEY) || '{}');
    return all && typeof all === 'object' && !Array.isArray(all) ? all : {};
  } catch {
    return {};
  }
}

export const pendingRides = userId => readAll()[userId] || [];

// false quando o aparelho não conseguiu gravar (sem storage ou cheio).
function setPending(userId, list) {
  const all = readAll();
  if (list.length) all[userId] = list;
  else delete all[userId];
  try { localStorage.setItem(KEY, JSON.stringify(all)); } catch { return false; }
  window.dispatchEvent(new Event(RIDE_PENDING_EVENT));
  return true;
}

export const discardPendingRide = (userId, clientId) => setPending(userId, pendingRides(userId).filter(r => r.client_id !== clientId));

// Salva o pedal; sem conexão, guarda na fila e devolve { pending: true }. Estoura
// quando o servidor recusa o pedal ou o aparelho não consegue guardar: quem chamou
// mantém o pedal na tela.
export async function saveRideOrQueue(userId, ride) {
  try {
    await saveRide(userId, ride);
    return { pending: false };
  } catch (err) {
    console.error('saveRide:', err);
    if (isRejectedByServer(err)) throw err;
    if (!setPending(userId, [...pendingRides(userId).filter(r => r.client_id !== ride.client_id), ride])) throw err;
    return { pending: true };
  }
}

async function send(userId) {
  let sent = 0;
  for (const { rejected, ...ride } of pendingRides(userId)) {
    try {
      await saveRide(userId, ride);
      discardPendingRide(userId, ride.client_id);
      sent++;
    } catch (err) {
      console.error('saveRide:', err);
      // Recusado fica na fila, marcado, para a pessoa decidir.
      if (isRejectedByServer(err) && !rejected) {
        setPending(userId, pendingRides(userId).map(r => (r.client_id === ride.client_id ? { ...r, rejected: true } : r)));
      }
    }
  }
  return sent;
}

let sending = null;

// Sobe a fila. Devolve quantos subiram. Chamadas ao mesmo tempo dividem o mesmo envio.
export function flushPendingRides(userId) {
  if (!userId || !pendingRides(userId).length) return Promise.resolve(0);
  sending ||= send(userId).finally(() => { sending = null; });
  return sending;
}

// Zona de privacidade nova: tira a zona também dos pedais que esperam internet.
export function applyZonesToPendingRides(userId, zones) {
  const list = pendingRides(userId);
  if (list.length) setPending(userId, list.map(r => ({ ...r, route: applyZones(r.route, zones) })));
}
