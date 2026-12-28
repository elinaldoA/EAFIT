import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../../context/useAuth';
import { useToast } from '../../context/useToast';
import { useBackToClose } from '../../hooks/useBackToClose';
import { useWakeLock } from '../../hooks/useWakeLock';
import { useGeoTracker, geoSupported } from '../corrida/useGeoTracker';
import { useStepCounter } from '../corrida/useStepCounter';
import { useStepSensor } from './useStepSensor';
import { useKeepAliveAudio } from '../corrida/useKeepAliveAudio';
import { gpsStatusText } from '../corrida/gpsStatus';
import { buzz } from '../corrida/haptics';
import { emptyMotion, motionStep } from '../corrida/autoPause';
import { readPref, writePref } from '../corrida/runPrefs';

import { formatClock, formatPace, paceSeconds } from '../corrida/runs';
import { t } from '../../lib/i18n';
import { useNow } from '../corrida/useLiveRun';
import {
  useLiveWalk, updateLiveWalk, getLiveWalk, elapsedMs, isPaused, pauseRun, resumeRun, setDistance, addSteps, addRoutePoint, liveSteps,
  autoPauseRun, autoResumeRun,
} from './liveWalk';
import { formatKm, formatSteps, WALK_AUTOPAUSE_KEY, WALK_VOICE_KEY } from './walks';
import { useWalkAnnouncements } from './useWalkAnnouncements';
import { cancelSpeech } from '../../lib/voice';
import LiveShareCard from '../corrida/LiveShareCard';
import { useLiveShareSync } from '../corrida/useLiveShare';
import { getLiveWalk as liveWalkNow, subscribeLiveWalk } from './liveWalk';
import WalkFinish, { WalkSaved } from './WalkFinish';
import { flushPendingWalks } from './pendingWalks';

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
  const { user } = useAuth();
  // Guarda qual caminhada está sendo finalizada: descartar não deixa a próxima abrir na tela de fim.
  const [finishingId, setFinishingId] = useState(null);
  const [saved, setSaved] = useState(null); // a caminhada que acabou de ser salva (WalkSaved)
  const [guardKey, setGuardKey] = useState(0);
  const running = !!walk && !isPaused(walk);
  const autoPaused = !!walk?.autoPaused;
  const [autoPauseOn, setAutoPauseOn] = useState(() => readPref(WALK_AUTOPAUSE_KEY));
  const [voiceOn, setVoiceOn] = useState(() => readPref(WALK_VOICE_KEY));
  useWalkAnnouncements(walk, now, voiceOn);
  useLiveShareSync(liveWalkNow, subscribeLiveWalk);
  const motion = useRef(emptyMotion());
  const autoOn = useRef(autoPauseOn);
  autoOn.current = autoPauseOn;

  useWakeLock(!!walk);
  useKeepAliveAudio(running);

  // App fechado no meio: o cronômetro contaria o tempo todo fora. Na volta, corta no último sinal.
  useEffect(() => {
    updateLiveWalk(s => (s && !isPaused(s) && Date.now() - (s.updatedAt || s.startedAt) > AWAY_MS
      ? pauseRun(s, s.updatedAt || s.startedAt) : s));
  }, []);

  // Caminhadas salvas sem internet sobem ao abrir o app e quando a conexão volta.
  useEffect(() => {
    const flush = () => {
      flushPendingWalks(user?.id).then(sent => { if (sent) toast(t('✅ Caminhada salva')); }).catch(err => console.error('flushPendingWalks:', err));
    };
    flush();
    window.addEventListener('online', flush);
    return () => window.removeEventListener('online', flush);
  }, [user?.id, toast]);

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

  // Pausa automática (corrida/autoPause.js): parado por alguns segundos, o cronômetro
  // para; ao andar de novo, volta sozinho. O GPS segue ligado para notar a volta.
  function handleSample(sample) {
    const cur = getLiveWalk();
    if (!cur?.gps || (isPaused(cur) && !cur.autoPaused)) return;
    const step = motionStep(motion.current, sample, !!cur.autoPaused, cur.segmentStart ?? 0);
    motion.current = step.motion;
    if (step.action?.type === 'pause' && autoOn.current) {
      updateLiveWalk(s => autoPauseRun(s, step.action.at));
      buzz('pause');
    } else if (step.action?.type === 'resume') {
      updateLiveWalk(s => autoResumeRun(s));
      buzz('resume');
    }
  }

  const geo = useGeoTracker({
    notifyTitle: t('Caminhada em andamento'),
    active: (running || autoPaused) && geoSupported(),
    paused: autoPaused,
    baseMeters: walk?.meters || 0,
    onMeters: (meters, at) => updateLiveWalk(s => setDistance(s, meters, at)),
    onFix: ({ lat, lon, jump, at }) => updateLiveWalk(s => addRoutePoint(s, lat, lon, { jump, now: at })),
    onSample: handleSample,
  });
  const toggleAutoPause = () => {
    const next = !autoPauseOn;
    setAutoPauseOn(next);
    writePref(WALK_AUTOPAUSE_KEY, next);
  };
  const toggleVoice = () => {
    const next = !voiceOn;
    setVoiceOn(next);
    writePref(WALK_VOICE_KEY, next);
    if (!next) cancelSpeech();
  };
  useStepSensor(walk?.id, running, walk?.segmentStart ?? null);
  const spm = useStepCounter(running, (steps, ms) => updateLiveWalk(s => addSteps(s, steps, ms)));

  // Caminhada salva: a em andamento já acabou, mas o resumo (com o compartilhar) segue aberto.
  if (!walk) return saved ? <WalkSaved record={saved} onClose={() => setSaved(null)} /> : null;

  if (finishingId === walk.id) {
    return <WalkFinish walk={walk} now={now} onBack={() => setFinishingId(null)} onSaved={record => { setFinishingId(null); setSaved(record); }} />;
  }

  const totalS = Math.floor(elapsedMs(walk, now) / 1000);
  const paused = isPaused(walk);
  const pace = paceSeconds(totalS, walk.meters);

  return (
    <div className="run-live walk-live" role="dialog" aria-modal="true" aria-label={t('Caminhada em andamento')}>
      <BackGuard key={guardKey} onBlocked={() => { toast(t('🚶 Caminhada em andamento — finalize para sair')); setGuardKey(k => k + 1); }} />
      <div className="run-live__top">
        <span className="run-live__brand">EAFIT · Walk</span>
        <div className="run-live__toggles">
          <button type="button" className="btn btn--ghost btn--sm" onClick={toggleVoice} aria-pressed={voiceOn}>
            {voiceOn ? t('🔊 Voz ligada') : t('🔇 Voz desligada')}
          </button>
          <button type="button" className="btn btn--ghost btn--sm" onClick={toggleAutoPause} aria-pressed={autoPauseOn}>
            {autoPauseOn ? t('Pausa auto ligada') : t('Pausa auto desligada')}
          </button>
        </div>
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
        {autoPaused ? t('Pausa automática: ande para continuar') : paused ? t('Pausada: o GPS está desligado') : gpsStatusText(geo.status, geo.accuracy)}
      </div>

      {walk.gps && <LiveShareCard run={walk} kind="walk" />}

      <div className="run-live__actions">
        {paused
          ? <button type="button" className="btn btn--primary run-live__btn" onClick={() => { buzz('resume'); updateLiveWalk(s => resumeRun(s)); }}>{t('▶ Continuar')}</button>
          : <button type="button" className="btn btn--ghost run-live__btn" onClick={() => { buzz('pause'); updateLiveWalk(s => pauseRun(s)); }}>{t('⏸ Pausar')}</button>}
        <button
          type="button" className="btn btn--primary run-live__btn run-live__finish"
          onClick={() => { buzz('done'); updateLiveWalk(s => pauseRun(s)); setFinishingId(walk.id); }}
        >{t('⏹ Parar')}</button>
      </div>
    </div>
  );
}
