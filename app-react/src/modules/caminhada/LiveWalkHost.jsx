import { useEffect, useState } from 'react';
import { useToast } from '../../context/useToast';
import { useBackToClose } from '../../hooks/useBackToClose';
import { useWakeLock } from '../../hooks/useWakeLock';
import { useGeoTracker, geoSupported } from '../corrida/useGeoTracker';
import { useStepCounter } from '../corrida/useStepCounter';
import { useKeepAliveAudio } from '../corrida/useKeepAliveAudio';
import { gpsStatusText } from '../corrida/gpsStatus';
import { buzz } from '../corrida/haptics';
import { formatClock, formatPace, paceSeconds } from '../corrida/runs';
import { t } from '../../lib/i18n';
import { useNow } from '../corrida/useLiveRun';
import {
  useLiveWalk, updateLiveWalk, elapsedMs, isPaused, pauseRun, resumeRun, setDistance, addSteps, addRoutePoint, liveSteps,
} from './liveWalk';
import { formatKm, formatSteps } from './walks';
import WalkFinish, { WalkSaved } from './WalkFinish';

// Caminhada parada por mais que isso (app fechado no meio) é cortada no último sinal.
const AWAY_MS = 3 * 60 * 1000;
const HEARTBEAT_MS = 20 * 1000;

function BackGuard({ onBlocked }) {
  useBackToClose(onBlocked);
  return null;
}

// Fica montado o tempo todo no EAFIT Walk. Com caminhada em andamento liga o GPS,
// o contador de passos e a tela acesa, e mostra a tela da caminhada por cima do app.
export default function LiveWalkHost() {
  const walk = useLiveWalk();
  const now = useNow(walk);
  const toast = useToast();
  const [finishing, setFinishing] = useState(false);
  const [saved, setSaved] = useState(null); // a caminhada que acabou de ser salva (WalkSaved)
  const [guardKey, setGuardKey] = useState(0);
  const running = !!walk && !isPaused(walk);

  useWakeLock(!!walk);
  useKeepAliveAudio(running);

  // App fechado no meio: o cronômetro contaria o tempo todo fora. Na volta, corta no último sinal.
  useEffect(() => {
    updateLiveWalk(s => (s && !isPaused(s) && Date.now() - (s.updatedAt || s.startedAt) > AWAY_MS
      ? pauseRun(s, s.updatedAt || s.startedAt) : s));
  }, []);

  // Marca de tempos em tempos que o app está aberto (parado no sinal vermelho, o GPS não manda leitura).
  useEffect(() => {
    if (!running) return undefined;
    const id = setInterval(() => updateLiveWalk(s => (s && !isPaused(s) ? { ...s, updatedAt: Date.now() } : s)), HEARTBEAT_MS);
    return () => clearInterval(id);
  }, [running, walk?.id]);

  useEffect(() => {
    if (!walk) return undefined;
    const warn = e => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [walk]);

  const geo = useGeoTracker({
    active: running && geoSupported(),
    baseMeters: walk?.meters || 0,
    onMeters: (meters, at) => updateLiveWalk(s => setDistance(s, meters, at)),
    onFix: ({ lat, lon, jump, at }) => updateLiveWalk(s => addRoutePoint(s, lat, lon, { jump, now: at })),
  });
  const spm = useStepCounter(running, (steps, ms) => updateLiveWalk(s => addSteps(s, steps, ms)));

  // Caminhada salva: a em andamento já acabou, mas o resumo (com o compartilhar) segue aberto.
  if (!walk) return saved ? <WalkSaved record={saved} onClose={() => setSaved(null)} /> : null;

  if (finishing) {
    return <WalkFinish walk={walk} now={now} onBack={() => setFinishing(false)} onSaved={record => { setFinishing(false); setSaved(record); }} />;
  }

  const totalS = Math.floor(elapsedMs(walk, now) / 1000);
  const paused = isPaused(walk);
  const pace = paceSeconds(totalS, walk.meters);

  return (
    <div className="run-live walk-live" role="dialog" aria-modal="true" aria-label={t('Caminhada em andamento')}>
      <BackGuard key={guardKey} onBlocked={() => { toast(t('🚶 Caminhada em andamento — finalize para sair')); setGuardKey(k => k + 1); }} />
      <div className="run-live__top">
        <span className="run-live__brand">EAFIT · Walk</span>
      </div>

      <div className={`run-live__clock${paused ? ' run-live__clock--paused' : ''}`} aria-live="off">{formatClock(totalS)}</div>
      {paused && <div className="run-live__paused" role="status">{t('Pausada')}</div>}

      <div className="run-live__stats">
        <div className="run-live__stat">
          <span className="run-live__value">{formatSteps(liveSteps(walk))}</span>
          <span className="run-live__label">{t('passos')}</span>
        </div>
        <div className="run-live__stat">
          <span className="run-live__value">{formatKm(walk.meters)}</span>
          <span className="run-live__label">{t('km')}</span>
        </div>
        <div className="run-live__stat">
          <span className="run-live__value">{formatPace(pace)}</span>
          <span className="run-live__label">{t('ritmo médio')}</span>
        </div>
      </div>

      {spm ? <div className="run-live__extra"><span>{t('👣 {v1} passos/min', { v1: spm })}</span></div> : null}

      <div className="run-live__gps">
        {paused ? t('Pausada: o GPS está desligado') : gpsStatusText(geo.status, geo.accuracy)}
      </div>

      <div className="run-live__actions">
        {paused
          ? <button type="button" className="btn btn--primary run-live__btn" onClick={() => { buzz('resume'); updateLiveWalk(s => resumeRun(s)); }}>{t('▶ Continuar')}</button>
          : <button type="button" className="btn btn--ghost run-live__btn" onClick={() => { buzz('pause'); updateLiveWalk(s => pauseRun(s)); }}>{t('⏸ Pausar')}</button>}
        <button
          type="button" className="btn btn--primary run-live__btn run-live__finish"
          onClick={() => { buzz('done'); updateLiveWalk(s => pauseRun(s)); setFinishing(true); }}
        >{t('⏹ Parar')}</button>
      </div>
    </div>
  );
}
