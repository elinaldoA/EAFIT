import { db } from './supabase';
import { calcStreak } from './utils';
import { todayDate } from '../data/treinoData';

// Dias seguidos treinando, contando o treino de hoje (que pode ainda estar na fila
// para subir), para o cartão de compartilhar. 0 sem conta ou sem rede.
export async function fetchStreak(userId, pauses) {
  if (!userId || typeof db?.from !== 'function') return 0;
  try {
    const { data, error } = await db.from('workouts').select('workout_date').eq('user_id', userId).eq('completed', true).order('workout_date', { ascending: false }).limit(400);
    if (error || !data) return 0;
    const today = todayDate();
    const dates = [today, ...data.map(w => w.workout_date).filter(d => d !== today)];
    return calcStreak(dates, pauses);
  } catch {
    return 0;
  }
}
