import { useCallback, useEffect, useState } from 'react';
import { isNative } from '../../lib/native';
import { getHealthState, connectHealth, readDailySteps } from '../../lib/nativeHealth';

// Passos do dia inteiro, do Health Connect (só no app Android). Ficam na memória:
// não vão para o servidor nem para o armazenamento do app (política de privacidade).
// steps: { 'YYYY-MM-DD': passos } ou null; state: null | 'unavailable' | 'off' | 'on'.
const REFRESH_MS = 2 * 60 * 1000;

export function useDeviceSteps(active = true) {
  const [state, setState] = useState(null);
  const [steps, setSteps] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!active || !isNative()) return undefined;
    let alive = true;
    const load = async () => {
      if (document.hidden) return;
      const s = await getHealthState();
      const data = s === 'on' ? await readDailySteps() : null;
      if (!alive) return;
      setState(s);
      // Leitura que falhou não apaga a anterior; permissão retirada apaga.
      setSteps(prev => (s !== 'on' ? null : data || prev));
    };
    load();
    const id = setInterval(load, REFRESH_MS);
    document.addEventListener('visibilitychange', load);
    return () => { alive = false; clearInterval(id); document.removeEventListener('visibilitychange', load); };
  }, [active]);

  const connect = useCallback(async () => {
    setBusy(true);
    const s = await connectHealth();
    setState(s);
    if (s === 'on') setSteps(await readDailySteps());
    setBusy(false);
  }, []);

  return { state, steps, busy, connect };
}
