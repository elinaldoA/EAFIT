// Primeiro acesso depois do cadastro: um cartão só, com o botão do treino.
const KEY = 'eafit_welcome_workout';

export function markWelcomeWorkout(userId) {
  try { localStorage.setItem(`${KEY}_${userId}`, '1'); } catch { /* sem storage */ }
}

export function hasWelcomeWorkout(userId) {
  try { return localStorage.getItem(`${KEY}_${userId}`) === '1'; } catch { return false; }
}

export function clearWelcomeWorkout(userId) {
  try { localStorage.removeItem(`${KEY}_${userId}`); } catch { /* sem storage */ }
}
