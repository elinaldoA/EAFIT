import { useEffect, useSyncExternalStore } from 'react';
import { getShare, subscribeShare, sendPosition, endShare, SEND_EVERY_MS } from './liveShare';
import { getLiveRun, subscribeLiveRun } from './liveRun';

export const useShare = () => useSyncExternalStore(subscribeShare, getShare, () => null);

// Montado no LiveRunHost: envia a posição da corrida compartilhada e encerra a
// transmissão quando a corrida acaba (salva ou descartada). O EAFIT Walk monta o
// mesmo hook no LiveWalkHost, passando a loja da caminhada.
export function useLiveShareSync(get = getLiveRun, subscribe = subscribeLiveRun) {
  const share = useShare();
  useEffect(() => {
    if (!share) return undefined;
    const tick = () => {
      const run = get();
      const over = share.ending || run?.id !== share.runId;
      (over ? endShare() : sendPosition(run)).catch(err => console.warn('useLiveShareSync:', err));
    };
    tick();
    // As leituras do GPS também disparam o envio: com a tela apagada o
    // intervalo do navegador atrasa, e o GPS do app Android continua chegando.
    const unsubscribe = subscribe(tick);
    const id = setInterval(tick, SEND_EVERY_MS);
    window.addEventListener('online', tick);
    return () => { unsubscribe(); clearInterval(id); window.removeEventListener('online', tick); };
  }, [share, get, subscribe]);
}
