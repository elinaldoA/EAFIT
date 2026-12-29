// Dados do usuário guardados no aparelho (cache de treino, perfil e a fila de
// escritas pendentes). Ficam atrelados a quem os gravou: sem isso, em aparelho
// compartilhado a pessoa seguinte herdava séries marcadas, cargas e notas da
// anterior, e a fila dela era reexecutada (e falhava na RLS) para sempre.
// Tema e idioma não entram: são do aparelho, não da conta. A trava de
// biometria entra: é da conta que a ligou.
import { clearQueueMirror } from './syncQueue';
import { USER_DATA_EVENT } from './userDataEvent';
import { releaseDeviceNotices } from './deviceNotices';

const OWNER_KEY = 'eafit_data_owner';
const PREFIXES = ['treino_', 'set_', 'carga_', 'profile_', 'warm_', 'hr_', 'onb_draft_'];
const EXACT = ['pendingSyncQueue', 'plan_cache', 'pr_best', 'dash_tab', 'reminders_enabled', 'coach_prefs', 'eafit_bio_lock', 'supplements_cache', 'fasting_cache', 'breath_prefs', 'injection_cache', 'breath_last_day', 'fasting_protocol', 'sleep_goal_min', 'sleep_prefs'];

// Atividade em andamento ou ainda não salva (corrida, caminhada e pedal): não se
// apaga na saída, para não se perder quando a sessão vence. Fica guardada à parte,
// em nome do dono, e só volta quando a mesma conta entrar.
const LIVE_KEYS = ['eafit_live_run', 'eafit_live_walk', 'eafit_live_ride'];
const PARKED_KEY = 'eafit_live_parked';

function safe(fn) {
  try { return fn(); } catch { return undefined; }
}

const readParked = () => safe(() => JSON.parse(localStorage.getItem(PARKED_KEY))) || {};
const writeParked = all => safe(() => {
  if (Object.keys(all).length) localStorage.setItem(PARKED_KEY, JSON.stringify(all));
  else localStorage.removeItem(PARKED_KEY);
});

function parkLive(owner, discard) {
  const all = readParked();
  if (discard && owner) delete all[owner];
  for (const key of LIVE_KEYS) {
    const value = localStorage.getItem(key);
    if (value == null) continue;
    if (owner && !discard) all[owner] = { ...all[owner], [key]: value };
    localStorage.removeItem(key);
  }
  writeParked(all);
}

function restoreLive(userId) {
  const all = readParked();
  if (!all[userId]) return false;
  for (const [key, value] of Object.entries(all[userId])) {
    if (LIVE_KEYS.includes(key) && localStorage.getItem(key) == null) localStorage.setItem(key, value);
  }
  delete all[userId];
  writeParked(all);
  return true;
}

const notify = cleared => safe(() => window.dispatchEvent(new CustomEvent(USER_DATA_EVENT, { detail: { cleared } })));

// discard: a conta foi excluída, então a atividade não salva vai junto.
export function clearUserLocalData({ discard = false } = {}) {
  safe(() => {
    parkLive(localStorage.getItem(OWNER_KEY), discard);
    Object.keys(localStorage).forEach(k => {
      if (EXACT.includes(k) || PREFIXES.some(p => k.startsWith(p))) localStorage.removeItem(k);
    });
    localStorage.removeItem(OWNER_KEY);
  });
  clearQueueMirror(); // a cópia da fila no IndexedDB também é da conta que saiu
  releaseDeviceNotices(); // lembretes e push também (sessão vencida, conta desativada ou trocada)
  notify(true);
}

// Chamado a cada sessão: se o dono dos dados locais é outro usuário, limpa tudo
// antes de o app ler o cache. Sem dono registrado (instalação anterior a esta
// versão) só registra — não dá para saber de quem são.
export function claimLocalData(userId) {
  if (!userId) return;
  safe(() => {
    const owner = localStorage.getItem(OWNER_KEY);
    if (owner && owner !== userId) clearUserLocalData();
    localStorage.setItem(OWNER_KEY, userId);
    if (restoreLive(userId)) notify(false);
  });
}
