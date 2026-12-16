import { useEffect, useRef } from 'react';
import { t, nQuilometros, nMinutos } from '../../lib/i18n';
import { speak } from '../../lib/voice';
import { coachVoiceOptions } from '../../lib/coach';
import { elapsedMs, isPaused, liveSteps } from './liveWalk';

export const TIME_EVERY_MIN = 10;

// "2 quilômetros. 24 minutos de caminhada."
export function kmText(km, totalS) {
  return t('{distancia}. {minutos} de caminhada.', { distancia: nQuilometros(km), minutos: nMinutos(Math.max(1, Math.round(totalS / 60))) });
}

export function timeText(min, steps) {
  return t('{minutos} de caminhada, {passos} passos.', { minutos: nMinutos(min), passos: steps });
}

// Avisos de voz da caminhada ao vivo (LiveWalkHost.jsx): cada km completo e cada
// 10 minutos. Ao reabrir o app no meio, o que já passou não é repetido.
export function useWalkAnnouncements(walk, now, voiceOn) {
  const id = walk?.id ?? null;
  const km = walk ? Math.floor((walk.meters || 0) / 1000) : 0;
  const totalS = walk ? Math.floor(elapsedMs(walk, now) / 1000) : 0;
  const block = Math.floor(totalS / (TIME_EVERY_MIN * 60));
  const paused = !!walk && isPaused(walk);
  const said = useRef(null);

  useEffect(() => {
    if (!walk) { said.current = null; return; }
    if (said.current?.id !== id) { said.current = { id, km, block }; return; }
    const prev = said.current;
    said.current = { id, km: Math.max(km, prev.km), block: Math.max(block, prev.block) };
    if (!voiceOn || paused) return;
    // Km e tempo no mesmo instante: fala só o km.
    let text = null;
    if (km > prev.km) text = kmText(km, totalS);
    else if (block > prev.block) text = timeText(block * TIME_EVERY_MIN, liveSteps(walk));
    if (text) speak(text, { ...coachVoiceOptions(), queue: true });
    // Só dispara na virada do km ou do bloco de tempo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, km, block]);
}
