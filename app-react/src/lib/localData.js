// Dados do usuário guardados no aparelho (cache de treino, perfil e a fila de
// escritas pendentes). Ficam atrelados a quem os gravou: sem isso, em aparelho
// compartilhado a pessoa seguinte herdava séries marcadas, cargas e notas da
// anterior, e a fila dela era reexecutada (e falhava na RLS) para sempre.
// Tema e idioma não entram: são do aparelho, não da conta. A trava de
// biometria entra: é da conta que a ligou.
import { clearQueueMirror, SYNC_QUEUE_EVENT } from './syncQueue';
import { USER_DATA_EVENT } from './userDataEvent';
import { releaseDeviceNotices } from './deviceNotices';

const OWNER_KEY = 'eafit_data_owner';

// Toda chave do localStorage precisa estar em uma destas listas
// (localData.keys.test.js falha se surgir uma fora delas).
// USER: dado da conta; apagado em qualquer saída.
const PREFIXES = [
  'treino_', 'set_', 'carga_', 'profile_', 'warm_', 'hr_', 'onb_draft_', 'auto_sug_', 'mobility_', 'cardio_timer_',
  'nutricao_', 'nutricaoEntries_', 'nutricaoUndo_', 'proteina_', 'agua_', 'water_caffeine_', 'workout_kcal_', 'workout_done_',
  'nutritionPlan_', 'customFoods_', 'exnote_',
];
const EXACT = [
  'plan_cache', 'pr_best', 'dash_tab', 'reminders_enabled', 'coach_prefs', 'eafit_bio_lock', 'supplements_cache', 'fasting_cache',
  'breath_prefs', 'injection_cache', 'breath_last_day', 'fasting_protocol', 'sleep_goal_min', 'sleep_prefs', 'day_swaps',
  'quick_workout', 'travel_workout', 'readiness_deload', 'foodUseCount', 'friend_share_kinds', 'run_live_share',
  'eafit_runs_cache', 'eafit_run_shoes', 'eafit_run_shoe_last', 'eafit_run_guided', 'eafit_run_events_loc', 'eafit_zones_retry',
  'eafit_walk_step_goal', 'eafit_bike_km_goal', 'eafit_live_run_seen', 'eafit_survey_snooze',
];
// ACCOUNT: marcas que já levam o id na chave (tutorial visto etc.); ficam na
// saída e são apagadas quando a conta é excluída.
const ACCOUNT_PREFIXES = [
  'eafit_is_trainer:', 'eafit_program_kind:', 'eafit_first_steps_dismissed_', 'eafit_welcome_workout_', 'eafit_name_prompt_dismissed:',
  'eafit_tutorial_done:', 'eafit_personal_invite_done:', 'eafit_goals_seen:', 'eafit_my_ref:', 'eafit_checkin_skip:', 'eafit_events_', 'eafit_client_',
];
// QUEUE: o que ainda não subiu. Na saída comum fica guardado só para o dono.
// PARK: sai da chave principal e volta quando a mesma conta entrar (atividade em
// andamento e fila de escritas). OWNED: mapa { userId: itens }, já separado.
const PARK_KEYS = ['eafit_live_run', 'eafit_live_walk', 'eafit_live_ride', 'pendingSyncQueue'];
const OWNED_QUEUES = ['eafit_runs_pending', 'eafit_walks_pending', 'eafit_rides_pending'];
const PARKED_KEY = 'eafit_live_parked';
// DEVICE: do aparelho, não da conta (tema, idioma, avisos fechados, catálogos).
const DEVICE_KEYS = [
  'theme', 'app_lang', OWNER_KEY, PARKED_KEY, 'eafit_season_banner', 'eafit_season_off', 'eafit_season_cache', 'eafit_sw_updated_at',
  'eafit_ref', 'eafit_utm', 'eafit_personal_invite', 'eafit_partner_campaign', 'eafit_signup_role', 'eafit_banner_dismissed',
  'eafit_mode', 'eafit_app_rating', 'eafit_coach_prompt_dismissed_at', 'eafit_friends_prompt_dismissed_at',
  'eafit_push_prompt_dismissed_at', 'exercise_media_custom', 'foodCatalog_v1', 'eafit_known_user', 'eafit_fcm_token',
  'eafit_sport_pref', 'eafit_modules', 'eafit_boot_module', 'eafit_staff_device', 'eafit_device_id', 'eafit_run_voice',
  'eafit_run_autopause', 'eafit_run_gps', 'eafit_run_battery_tip', 'eafit_run_filters', 'eafit_walk_autopause', 'eafit_walk_voice',
  'eafit_bike_type', 'eafit_bike_autopause', 'eafit_bike_voice', 'plate_set', 'eafit_install_open', 'eafit_visitor_marked',
];
const DEVICE_PREFIXES = ['plate_bar_', 'eafit_visit_', 'eafit_perm_primer_'];

const isUserKey = k => EXACT.includes(k) || PREFIXES.some(p => k.startsWith(p));
const isAccountKey = k => ACCOUNT_PREFIXES.some(p => k.startsWith(p));

// Em qual lista a chave está: 'queue' | 'account' | 'device' | 'user' | null.
export function classifyKey(k) {
  if (PARK_KEYS.includes(k) || OWNED_QUEUES.includes(k)) return 'queue';
  if (isAccountKey(k)) return 'account';
  if (DEVICE_KEYS.includes(k) || DEVICE_PREFIXES.some(p => k.startsWith(p))) return 'device';
  return isUserKey(k) ? 'user' : null;
}

// Chaves por data gravadas antes de levarem o id da conta (lib/userKey.js).
const DATED_KEY = /^(agua|proteina|nutricao|nutricaoEntries|nutricaoUndo|water_caffeine|workout_kcal|workout_done|mobility|auto_sug)_\d{4}-\d{2}-\d{2}[^:]*$/;

function migrateDatedKeys(userId) {
  Object.keys(localStorage).filter(k => DATED_KEY.test(k)).forEach(k => {
    const next = `${k}:${userId}`;
    if (localStorage.getItem(next) == null) localStorage.setItem(next, localStorage.getItem(k));
    localStorage.removeItem(k);
  });
}

function safe(fn) {
  try { return fn(); } catch { return undefined; }
}

const readParked = () => safe(() => JSON.parse(localStorage.getItem(PARKED_KEY))) || {};
const writeParked = all => safe(() => {
  if (Object.keys(all).length) localStorage.setItem(PARKED_KEY, JSON.stringify(all));
  else localStorage.removeItem(PARKED_KEY);
});

function parkQueues(owner, discard) {
  const all = readParked();
  if (discard && owner) delete all[owner];
  for (const key of PARK_KEYS) {
    const value = localStorage.getItem(key);
    if (value == null) continue;
    if (owner && !discard) all[owner] = { ...all[owner], [key]: value };
    localStorage.removeItem(key);
  }
  writeParked(all);
}

// Conta excluída: tira também as filas por dono e as marcas com o id dela.
function dropAccount(owner) {
  for (const key of OWNED_QUEUES) {
    safe(() => {
      const all = JSON.parse(localStorage.getItem(key));
      if (!all || !(owner in all)) return;
      delete all[owner];
      if (Object.keys(all).length) localStorage.setItem(key, JSON.stringify(all));
      else localStorage.removeItem(key);
    });
  }
  Object.keys(localStorage).forEach(k => { if (isAccountKey(k) && k.includes(owner)) localStorage.removeItem(k); });
}

// Fila de escritas guardada + a que já esteja no aparelho (a guardada é mais antiga).
function mergeQueues(parked, current) {
  try { return JSON.stringify([...JSON.parse(parked), ...JSON.parse(current)]); } catch { return current; }
}

function restoreParked(userId) {
  const all = readParked();
  if (!all[userId]) return false;
  for (const [key, value] of Object.entries(all[userId])) {
    if (!PARK_KEYS.includes(key)) continue;
    const current = localStorage.getItem(key);
    if (current == null) localStorage.setItem(key, value);
    else if (key === 'pendingSyncQueue') localStorage.setItem(key, mergeQueues(value, current));
  }
  delete all[userId];
  writeParked(all);
  return true;
}

const notify = cleared => safe(() => window.dispatchEvent(new CustomEvent(USER_DATA_EVENT, { detail: { cleared } })));

// discard: a conta foi excluída, então o que não subiu vai junto.
export function clearUserLocalData({ discard = false } = {}) {
  safe(() => {
    const owner = localStorage.getItem(OWNER_KEY);
    parkQueues(owner, discard);
    if (discard && owner) dropAccount(owner);
    Object.keys(localStorage).forEach(k => { if (isUserKey(k)) localStorage.removeItem(k); });
    localStorage.removeItem(OWNER_KEY);
  });
  // os mapas em cache mostram por onde a pessoa que saiu correu ou pedalou
  safe(() => { globalThis.caches?.delete('run-map-tiles')?.catch(() => {}); });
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
    migrateDatedKeys(userId);
    if (restoreParked(userId)) {
      window.dispatchEvent(new Event(SYNC_QUEUE_EVENT));
      notify(false);
    }
  });
}
