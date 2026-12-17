import { useEffect } from 'react';
import { isNative } from '../../lib/native';
import { startStepSensor, readStepSensor, stopStepSensor } from '../../lib/stepSensor';
import { updateLiveWalk, addSensorSteps } from './liveWalk';

const POLL_MS = 5000;
// O pedido de permissão pode cair junto com o da localização: tenta de novo algumas vezes.
const MAX_TRIES = 3;

// Sensor de passos do Android durante a caminhada ao vivo (só no app). Escuta enquanto
// existir caminhada (`walkId`) e lê enquanto ela roda, na volta ao app e ao pausar.
export function useStepSensor(walkId, running, seg) {
  useEffect(() => {
    if (!walkId || !isNative()) return undefined;
    let tries = 0;
    let done = false;
    let busy = false;
    const start = async () => {
      if (done || busy || tries >= MAX_TRIES || document.hidden) return;
      busy = true;
      tries += 1;
      done = await startStepSensor();
      busy = false;
    };
    start();
    const id = setInterval(start, POLL_MS);
    return () => { clearInterval(id); stopStepSensor(); };
  }, [walkId]);

  useEffect(() => {
    if (!walkId || !running || !isNative()) return undefined;
    const read = async () => {
      const reading = await readStepSensor();
      if (reading) updateLiveWalk(s => (s?.id === walkId ? addSensorSteps(s, reading, seg) : s));
    };
    read();
    const id = setInterval(read, POLL_MS);
    document.addEventListener('visibilitychange', read);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', read);
      read();
    };
  }, [walkId, running, seg]);
}
