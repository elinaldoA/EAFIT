import { db } from './supabase';
import { trackFeature } from './tracking';
import { cleanMicros } from './micronutrients';
import { MEALS } from './nutritionEntries';

// Restaurar o backup (JSON) baixado em Perfil → Exportar e backup. Traz de volta para a conta
// atual o que dá para recolocar com segurança: preferências do perfil, treinos e séries, peso,
// água, proteína e calorias do dia, diário alimentar, medidas e check-ins. Nunca apaga nem
// sobrescreve o que a conta já tem (dia que já existe é pulado) e dá para repetir sem duplicar.
// Fora da restauração: planos de treino, fotos, corridas, amigos, desafios e mensagens.

const isDate = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
const num = (v, min = -Infinity, max = Infinity) => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= min && n <= max ? n : null;
};
const chunks = (list, size) => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, i * size + size));
const arr = v => (Array.isArray(v) ? v : []);

export const MAX_BACKUP_BYTES = 30 * 1024 * 1024;

// Só estas preferências voltam do perfil (nunca e-mail, datas da conta, vínculos ou códigos).
export const PROFILE_KEYS = [
  'nome', 'apelido', 'sexo', 'idade', 'peso', 'pesoAlvo', 'altura', 'meta', 'nivel', 'weeklyGoal', 'trainingHour',
  'macroAgua', 'waterBottleMl', 'waterTrainingBonus', 'waterFrom', 'waterTo', 'waterOnlyBehind', 'quietFrom', 'quietTo',
  'nutritionGoalOverride', 'dietRestrictions', 'savedMeals', 'weightUnit', 'autoSuggest', 'lang', 'friendShare',
  'lesoes', 'restricoes', 'emergenciaNome', 'emergenciaTel',
];

export function cleanProfile(profile) {
  const out = {};
  if (!profile || typeof profile !== 'object') return out;
  for (const key of PROFILE_KEYS) {
    const v = profile[key];
    if (v === undefined || v === null || typeof v === 'function') continue;
    if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean' || typeof v === 'object') out[key] = v;
  }
  return out;
}

// { backup } com o arquivo lido, ou { error } com o motivo.
export function parseBackup(text) {
  if (typeof text !== 'string' || !text.trim()) return { error: 'empty' };
  if (text.length > MAX_BACKUP_BYTES) return { error: 'too_big' };
  let data;
  try { data = JSON.parse(text); } catch { return { error: 'invalid' }; }
  const looksLikeBackup = data && typeof data === 'object' && !Array.isArray(data)
    && typeof data.exportedAt === 'string' && Array.isArray(data.workouts);
  if (!looksLikeBackup) return { error: 'not_backup' };
  return { backup: data };
}

// O que o arquivo tem para restaurar (para mostrar antes de confirmar).
export function summarizeBackup(b) {
  return {
    exportedAt: String(b.exportedAt).slice(0, 10),
    profile: Object.keys(cleanProfile(b.profile)).length > 0,
    workouts: arr(b.workouts).filter(w => isDate(w.workout_date)).length,
    sets: arr(b.exerciseSets).length,
    weights: arr(b.weightLogs).filter(r => isDate(r.log_date) && num(r.peso, 20, 400) !== null).length,
    water: arr(b.waterLogs).filter(r => isDate(r.log_date)).length,
    protein: arr(b.proteinLogs).filter(r => isDate(r.log_date)).length,
    entries: arr(b.nutritionEntries).filter(r => isDate(r.log_date) && r.name).length,
    measurements: arr(b.bodyMeasurements).filter(r => isDate(r.measured_on)).length,
    checkins: arr(b.dailyCheckins).filter(r => isDate(r.checkin_date)).length,
    sleep: arr(b.sleepLogs).filter(r => isDate(r.sleep_date)).length,
  };
}

async function existingDates(table, column, userId) {
  const { data, error } = await db.from(table).select(column).eq('user_id', userId).limit(20000);
  if (error) throw error;
  return new Set((data || []).map(r => String(r[column]).slice(0, 10)));
}

async function insertAll(table, rows, options) {
  let done = 0;
  for (const part of chunks(rows, 500)) {
    const { error } = options ? await db.from(table).upsert(part, options) : await db.from(table).insert(part);
    if (error) throw error;
    done += part.length;
  }
  return done;
}

// Seções, cada uma independente: se uma falha, as outras seguem e a falha é relatada.
export async function restoreBackup(userId, b, { updateProfile } = {}) {
  trackFeature('restore');
  const restored = {};
  const failed = [];
  const step = async (name, fn) => {
    try { restored[name] = await fn(); } catch (err) { console.error(`restore ${name}:`, err); failed.push(name); restored[name] = 0; }
  };

  await step('profile', async () => {
    const fields = cleanProfile(b.profile);
    if (!updateProfile || !Object.keys(fields).length) return 0;
    const { error } = await updateProfile(fields);
    if (error) throw error;
    return Object.keys(fields).length;
  });

  await step('weights', async () => {
    const have = await existingDates('weight_logs', 'log_date', userId);
    const seen = new Set();
    const rows = arr(b.weightLogs)
      .filter(r => isDate(r.log_date) && num(r.peso, 20, 400) !== null && !have.has(r.log_date) && !seen.has(r.log_date) && seen.add(r.log_date))
      .map(r => ({ user_id: userId, log_date: r.log_date, weight: num(r.peso) }));
    return insertAll('weight_logs', rows);
  });

  await step('water', async () => {
    const rows = arr(b.waterLogs)
      .filter(r => isDate(r.log_date) && num(r.amount_ml, 0, 30000) !== null)
      .map(r => ({ user_id: userId, log_date: r.log_date, amount_ml: Math.round(num(r.amount_ml)) }));
    return insertAll('water_logs', rows, { onConflict: 'user_id,log_date', ignoreDuplicates: true });
  });

  await step('protein', async () => {
    const rows = arr(b.proteinLogs)
      .filter(r => isDate(r.log_date))
      .map(r => ({
        user_id: userId, log_date: r.log_date,
        amount_g: Math.round(num(r.amount_g, 0, 5000) ?? 0), kcal: Math.round(num(r.kcal, 0, 50000) ?? 0),
        carbs_g: Math.round(num(r.carbs_g, 0, 5000) ?? 0), fat_g: Math.round(num(r.fat_g, 0, 5000) ?? 0),
      }));
    return insertAll('protein_logs', rows, { onConflict: 'user_id,log_date', ignoreDuplicates: true });
  });

  await step('measurements', async () => {
    const rows = arr(b.bodyMeasurements)
      .filter(r => isDate(r.measured_on))
      .map(r => ({
        user_id: userId, measured_on: r.measured_on,
        cintura: num(r.cintura, 20, 300), quadril: num(r.quadril, 20, 300), peito: num(r.peito, 20, 300),
        braco: num(r.braco, 10, 100), coxa: num(r.coxa, 20, 150),
      }));
    return insertAll('body_measurements', rows, { onConflict: 'user_id,measured_on', ignoreDuplicates: true });
  });

  await step('checkins', async () => {
    const level = v => { const n = num(v, 1, 5); return n === null ? null : Math.round(n); };
    const rows = arr(b.dailyCheckins)
      .filter(r => isDate(r.checkin_date) && level(r.energy) && level(r.sleep) && level(r.mood))
      .map(r => ({ user_id: userId, checkin_date: r.checkin_date, energy: level(r.energy), sleep: level(r.sleep), mood: level(r.mood) }));
    return insertAll('daily_checkins', rows, { onConflict: 'user_id,checkin_date', ignoreDuplicates: true });
  });

  await step('sleep', async () => {
    const rows = arr(b.sleepLogs)
      .filter(r => isDate(r.sleep_date) && num(r.minutes, 30, 1080) !== null)
      .map(r => {
        const q = num(r.quality, 1, 5);
        return { user_id: userId, sleep_date: r.sleep_date, minutes: Math.round(num(r.minutes, 30, 1080)), quality: q === null ? null : Math.round(q) };
      });
    return insertAll('sleep_logs', rows, { onConflict: 'user_id,sleep_date', ignoreDuplicates: true });
  });

  await step('entries', async () => {
    const { data, error } = await db.from('nutrition_entries').select('log_date, meal, name, kcal, protein_g').eq('user_id', userId).limit(50000);
    if (error) throw error;
    const sig = r => `${String(r.log_date).slice(0, 10)}|${r.meal}|${r.name}|${r.kcal}|${r.protein_g}`;
    const seen = new Set((data || []).map(sig));
    const rows = [];
    for (const r of arr(b.nutritionEntries)) {
      if (!isDate(r.log_date) || !r.name) continue;
      const row = {
        id: crypto.randomUUID(), user_id: userId, log_date: r.log_date,
        meal: MEALS.includes(r.meal) ? r.meal : 'outro',
        name: String(r.name).trim().slice(0, 60) || 'Alimento', icon: String(r.icon || '🍽️').slice(0, 8),
        protein_g: Math.round(num(r.protein_g, 0, 1000) ?? 0), kcal: Math.round(num(r.kcal, 0, 5000) ?? 0),
        carbs_g: Math.round(num(r.carbs_g, 0, 1000) ?? 0), fat_g: Math.round(num(r.fat_g, 0, 1000) ?? 0),
        fiber_g: num(r.fiber_g, 0, 1000), sodium_mg: num(r.sodium_mg, 0, 100000),
        sugar_g: num(r.sugar_g, 0, 1000), sat_fat_g: num(r.sat_fat_g, 0, 1000), micros: cleanMicros(r.micros),
      };
      if (seen.has(sig(row))) continue;
      seen.add(sig(row));
      rows.push(row);
    }
    return insertAll('nutrition_entries', rows);
  });

  await step('workouts', async () => {
    const have = await existingDates('workouts', 'workout_date', userId);
    const fresh = [];
    const seen = new Set();
    for (const w of arr(b.workouts)) {
      if (!isDate(w.workout_date) || have.has(w.workout_date) || seen.has(w.workout_date)) continue;
      seen.add(w.workout_date);
      fresh.push(w);
    }
    const newIdByOld = new Map();
    for (const part of chunks(fresh, 200)) {
      const { data, error } = await db.from('workouts').insert(part.map(w => ({
        user_id: userId, workout_date: w.workout_date, day_of_week: String(w.day_of_week || '').slice(0, 30) || '—',
        completed: !!w.completed, notes: w.notes ? String(w.notes).slice(0, 2000) : null,
        rating: num(w.rating, 1, 5), started_at: w.started_at || null, finished_at: w.finished_at || null,
        duration_seconds: num(w.duration_seconds, 0, 86400),
      }))).select('id');
      if (error) throw error;
      part.forEach((w, i) => { if (data?.[i]?.id) newIdByOld.set(w.id, data[i].id); });
    }
    const sets = arr(b.exerciseSets)
      .filter(s => newIdByOld.has(s.workout_id) && s.exercise_name && Number.isInteger(Number(s.set_number)))
      .map(s => ({
        workout_id: newIdByOld.get(s.workout_id), exercise_name: String(s.exercise_name).slice(0, 120), set_number: Number(s.set_number),
        carga: num(s.carga), reps: num(s.reps), completed: !!s.completed,
        duracao_min: num(s.duracao_min), distancia_km: num(s.distancia_km), duracao_s: num(s.duracao_s),
      }));
    await insertAll('exercise_sets', sets, { onConflict: 'workout_id,exercise_name,set_number', ignoreDuplicates: true });
    return newIdByOld.size;
  });

  return { restored, failed };
}
