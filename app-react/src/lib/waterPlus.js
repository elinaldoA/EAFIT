import { readWorkoutKcal } from './nutritionGoals';
import { addDays } from './pause';
import { upsertWaterLog } from './waterLog';
import { enqueue } from './syncQueue';
import { t } from './i18n';
import { userKey } from './userKey';

// Hidratação, mais controle: meta do dia com bônus de treino, volume livre e garrafa própria,
// bebidas (cafeína), dia anterior e janela dos lembretes. Tudo na conta (user_metadata) ou no
// aparelho, sem migration.

// ---- Meta com treino -------------------------------------------------------------------
export const TRAINING_WATER_BONUS_ML = 500;

const trainedKey = date => userKey(`workout_done_${date}`);
export function markTrained(date) {
  try { localStorage.setItem(trainedKey(date), '1'); } catch { /* sem storage: só não entra o bônus */ }
}
export function trainedOn(date) {
  try { return localStorage.getItem(trainedKey(date)) === '1' || readWorkoutKcal(date) > 0; } catch { return false; }
}

export const REMINDER_HOURS = { min: 6, max: 22 };
const hourOf = v => {
  const n = Number(v);
  return Number.isInteger(n) && n >= REMINDER_HOURS.min && n <= REMINDER_HOURS.max ? n : null;
};

// Preferências de água da conta, descartando o que vier torto.
export function readWaterPrefs(md = {}) {
  const bottle = Number(md?.waterBottleMl);
  let from = hourOf(md?.waterFrom);
  let to = hourOf(md?.waterTo);
  if (from != null && to != null && from > to) { from = null; to = null; }
  return {
    trainingBonus: md?.waterTrainingBonus !== false,
    bottleMl: Number.isInteger(bottle) && bottle >= 100 && bottle <= 3000 ? bottle : null,
    from, to,
    onlyBehind: md?.waterOnlyBehind === true,
  };
}

export function waterBonusMl(prefs, trained) {
  return prefs?.trainingBonus && trained ? TRAINING_WATER_BONUS_ML : 0;
}
export function effectiveWaterGoalMl(baseMl, prefs, trained) {
  return Math.round(baseMl + waterBonusMl(prefs, trained));
}

// ---- Volume livre ----------------------------------------------------------------------
export const AMOUNT_LIMITS = { min: 50, max: 3000 };
export function cleanAmountMl(input) {
  const n = Number(String(input ?? '').trim().replace(',', '.'));
  if (!Number.isFinite(n) || n < AMOUNT_LIMITS.min || n > AMOUNT_LIMITS.max) return { error: 'range' };
  return { value: Math.round(n) };
}

// ---- Bebidas ---------------------------------------------------------------------------
// Todas contam como água; chá e café também somam a cafeína (mg por 100 ml, médias de preparo
// caseiro). Álcool não está na lista de propósito: não hidrata.
export const BEVERAGES = [
  { key: 'agua', icon: '💧', label: () => t('Água'), caffeinePer100: 0 },
  { key: 'coco', icon: '🥥', label: () => t('Água de coco'), caffeinePer100: 0 },
  { key: 'isotonico', icon: '⚡', label: () => t('Isotônico'), caffeinePer100: 0 },
  { key: 'cha', icon: '🍵', label: () => t('Chá'), caffeinePer100: 12 },
  { key: 'cafe', icon: '☕', label: () => t('Café'), caffeinePer100: 40 },
];
export const CAFFEINE_LIMIT_MG = 400;

export function caffeineMg(beverageKey, ml) {
  const b = BEVERAGES.find(x => x.key === beverageKey);
  return b ? Math.round((b.caffeinePer100 * ml) / 100) : 0;
}

const caffeineKey = date => userKey(`water_caffeine_${date}`);
export function readCaffeine(date) {
  try { return Number(localStorage.getItem(caffeineKey(date))) || 0; } catch { return 0; }
}
export function addCaffeine(date, mg) {
  if (!(mg > 0)) return readCaffeine(date);
  const total = readCaffeine(date) + mg;
  try { localStorage.setItem(caffeineKey(date), String(total)); } catch { /* só neste aparelho, e sem storage */ }
  return total;
}
export function removeCaffeine(date, mg) {
  const total = Math.max(0, readCaffeine(date) - (mg > 0 ? mg : 0));
  try { localStorage.setItem(caffeineKey(date), String(total)); } catch { /* sem storage */ }
  return total;
}

// ---- Dia anterior ----------------------------------------------------------------------
// A tela carrega 14 dias (hoje e os 13 anteriores): é o que dá para mostrar o total atual.
export const PAST_WATER_DAYS = 13;
// De ontem até 13 dias atrás.
export function pastWaterDates(today, count = PAST_WATER_DAYS) {
  return Array.from({ length: count }, (_, i) => addDays(today, -(i + 1)));
}

// Define o total de água de um dia passado; sem rede, vai para a fila.
export async function setPastWater(userId, date, amountMl) {
  try {
    await upsertWaterLog(userId, date, amountMl);
    return true;
  } catch (err) {
    console.error('setPastWater:', err);
    enqueue('water_log', { userId, date, amountMl });
    return false;
  }
}

// ---- Janela e ritmo dos lembretes ------------------------------------------------------
// Mantenha em sincronia com supabase/functions/_shared/waterReminders.ts (o servidor é Deno e
// este bundle é Vite: duplicado de propósito; waterReminders.parity.test.js garante o mesmo resultado).
export const WATER_REMINDER_TIMES = ['09:00', '11:00', '13:00', '15:00', '17:00', '19:00', '21:00'];

export function waterTimesFor(prefs) {
  return WATER_REMINDER_TIMES.filter(time => {
    const h = Number(time.slice(0, 2));
    return (prefs?.from == null || h >= prefs.from) && (prefs?.to == null || h <= prefs.to);
  });
}

// Fração da meta que já deveria estar bebida naquele horário (linear das 8h às 21h).
export function expectedWaterFraction(time) {
  const h = Number(time.slice(0, 2)) + Number(time.slice(3, 5)) / 60;
  return Math.min(1, Math.max(0, (h - 8) / 13));
}

export function shouldRemindWater(time, currentMl, goalMl, prefs) {
  if (!waterTimesFor(prefs).includes(time)) return false;
  if (currentMl >= goalMl) return false;
  if (prefs?.onlyBehind && currentMl >= goalMl * expectedWaterFraction(time)) return false;
  return true;
}
