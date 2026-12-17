import { registerPlugin } from '@capacitor/core';

// Sensor de passos do Android (StepSensorPlugin.java, só no app). Conta em hardware,
// inclusive com a tela apagada. Falha em silêncio: APK antigo, sem sensor ou sem permissão.
const StepSensor = registerPlugin('StepSensor');

export async function startStepSensor() {
  try { return !!(await StepSensor.start()).started; } catch { return false; }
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
