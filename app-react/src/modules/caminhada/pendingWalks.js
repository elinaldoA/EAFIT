import { isRejectedByServer } from '../corrida/runs';
import { applyZones } from '../corrida/route';
import { saveWalk } from './walks';

// Fila de envio do EAFIT Walk: caminhada salva sem internet fica no aparelho, em
// nome do dono, e sobe sozinha depois. O client_id evita repetir no servidor.

const KEY = 'eafit_walks_pending';
export const WALK_PENDING_EVENT = 'eafit:walk-pending';

function readAll() {
  try {
    const all = JSON.parse(localStorage.getItem(KEY) || '{}');
    return all && typeof all === 'object' && !Array.isArray(all) ? all : {};
  } catch {
    return {};
  }
}

export const pendingWalks = userId => readAll()[userId] || [];

// false quando o aparelho não conseguiu gravar (sem storage ou cheio).
function setPending(userId, list) {
  const all = readAll();
  if (list.length) all[userId] = list;
  else delete all[userId];
  try { localStorage.setItem(KEY, JSON.stringify(all)); } catch { return false; }
  window.dispatchEvent(new Event(WALK_PENDING_EVENT));
  return true;
}

export const discardPendingWalk = (userId, clientId) => setPending(userId, pendingWalks(userId).filter(w => w.client_id !== clientId));

// Salva a caminhada; sem conexão, guarda na fila e devolve pending: true. Estoura
// quando o servidor recusa ou o aparelho não consegue guardar: quem chamou mantém
// a caminhada na tela.
export async function saveWalkOrQueue(userId, walk) {
  try {
    return { pending: false, record: await saveWalk(userId, walk) };
  } catch (err) {
    console.error('saveWalk:', err);
    if (isRejectedByServer(err)) throw err;
    if (!setPending(userId, [...pendingWalks(userId).filter(w => w.client_id !== walk.client_id), walk])) throw err;
    return { pending: true, record: walk };
  }
}

async function send(userId) {
  let sent = 0;
  for (const { rejected, ...walk } of pendingWalks(userId)) {
    try {
      await saveWalk(userId, walk);
      discardPendingWalk(userId, walk.client_id);
      sent++;
    } catch (err) {
      console.error('saveWalk:', err);
      // Recusada fica na fila, marcada, para a pessoa decidir.
      if (isRejectedByServer(err) && !rejected) {
        setPending(userId, pendingWalks(userId).map(w => (w.client_id === walk.client_id ? { ...w, rejected: true } : w)));
      }
    }
  }
  return sent;
}

let sending = null;

// Sobe a fila. Devolve quantas subiram. Chamadas ao mesmo tempo dividem o mesmo envio.
export function flushPendingWalks(userId) {
  if (!userId || !pendingWalks(userId).length) return Promise.resolve(0);
  sending ||= send(userId).finally(() => { sending = null; });
  return sending;
}

// Zona de privacidade nova: tira a zona também das caminhadas que esperam internet.
export function applyZonesToPendingWalks(userId, zones) {
  const list = pendingWalks(userId);
  if (list.length) setPending(userId, list.map(w => (w.route ? { ...w, route: applyZones(w.route, zones) } : w)));
}
