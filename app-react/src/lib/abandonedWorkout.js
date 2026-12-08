// Treino iniciado e esquecido: o cronômetro ficou ligado (ou pausado) por horas.
export const ABANDONED_AFTER_MS = 3 * 3600000;

export function findAbandonedDay(planDays, now = Date.now()) {
  return (planDays || []).find(day => {
    try {
      const timer = JSON.parse(localStorage.getItem(`treino_${day.dia}_timer`));
      return (timer?.status === 'running' || timer?.status === 'paused') && now - timer.startedAt > ABANDONED_AFTER_MS;
    } catch {
      return false;
    }
  }) || null;
}

export function dropLocalTimer(dayName) {
  localStorage.removeItem(`treino_${dayName}_timer`);
}
