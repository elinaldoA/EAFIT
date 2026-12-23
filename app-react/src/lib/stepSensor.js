import { registerPlugin } from '@capacitor/core';
import { wasRecentlyAnswered } from './permissionPrimer';

// Sensor de passos do Android (StepSensorPlugin.java, só no app). Conta em hardware,
// inclusive com a tela apagada. Falha em silêncio: APK antigo, sem sensor ou sem permissão.
export const StepSensor = registerPlugin('StepSensor');

// start() pede a permissão de atividade física se ainda não houver. Se a pessoa já
// respondeu à explicação (inclusive "Agora não"), só liga o sensor com a permissão
// concedida, sem reabrir o pedido do sistema.
export async function startStepSensor() {
  try {
    if (wasRecentlyAnswered('activity')) {
      const { activity } = await StepSensor.checkPermissions();
      if (activity !== 'granted') return false;
    }
    return !!(await StepSensor.start()).started;
  } catch { return false; }
}

// { first, total } do contador acumulado, ou null enquanto não há leitura.
export async function readStepSensor() {
  try {
    const r = await StepSensor.read();
    return Number.isFinite(r?.total) ? { first: r.first, total: r.total } : null;
  } catch { return null; }
}

export async function stopStepSensor() {
  try { await StepSensor.stop(); } catch { /* nada a parar */ }
}
