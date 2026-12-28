import { useEffect, useRef, useState } from 'react';
import { useToast } from '../../context/useToast';
import { useAuth } from '../../context/useAuth';
import { useBackToClose } from '../../hooks/useBackToClose';
import { useWakeLock } from '../../hooks/useWakeLock';
import { useGeoTracker, geoSupported } from '../corrida/useGeoTracker';
import { useKeepAliveAudio } from '../corrida/useKeepAliveAudio';
import { useNow } from '../corrida/useLiveRun';
import { gpsStatusText } from '../corrida/gpsStatus';
import { buzz } from '../corrida/haptics';
import { emptyMotion, motionStep } from '../corrida/autoPause';
import { readPref, writePref } from '../corrida/runPrefs';
import { formatClock } from '../corrida/runs';
import RouteDrawing from '../corrida/RouteDrawing';
import { t } from '../../lib/i18n';
import { speak, cancelSpeech } from '../../lib/voice';
import {
  useLiveRide, updateLiveRide, getLiveRide, elapsedMs, isPaused, pauseRun, resumeRun, addRoutePoint, autoPauseRun, autoResumeRun,
  setRideDistance, addRideAltitude, currentSpeedKmh, RIDE_MAX_SPEED_MS,
} from './liveRide';
import { formatKm1, formatSpeed, avgSpeed, RIDE_AUTOPAUSE_KEY, RIDE_VOICE_KEY } from './rides';
import RideFinish from './RideFinish';
import { flushPendingRides } from './pendingRides';

// Pedal parado por mais que isso (app fechado no meio) é cortado no último sinal.
const AWAY_MS = 3 * 60 * 1000;
const HEARTBEAT_MS = 20 * 1000;
// A voz avisa a cada tantos km.
const VOICE_EVERY_M = 5000;

function BackGuard({ onBlocked }) {
  useBackToClose(onBlocked);
  return null;
}

// Fica montado o tempo todo no EAFIT Bike. Com pedal em andamento liga o GPS e a
// tela acesa, e mostra a tela do pedal por cima do app.
export default function LiveRideHost() {
  const ride = useLiveRide();
  const now = useNow(ride);
  const toast = useToast();
  const { user } = useAuth();
  // Guarda qual pedal está sendo finalizado: descartar ou salvar não deixa o próximo abrir no fim.
  const [finishingId, setFinishingId] = useState(null);
  const [guardKey, setGuardKey] = useState(0);
  const running = !!ride && !isPaused(ride);
  const autoPaused = !!ride?.autoPaused;
  const [autoPauseOn, setAutoPauseOn] = useState(() => readPref(RIDE_AUTOPAUSE_KEY));
  const [voiceOn, setVoiceOn] = useState(() => readPref(RIDE_VOICE_KEY));
  const motion = useRef(emptyMotion());

  useWakeLock(!!ride);
  // Também na pausa automática: sem o áudio a página congela e não percebe a volta.
  useKeepAliveAudio(running || autoPaused);

  // Sem pedal, as escolhas feitas na aba Pedalar valem para o próximo.
  useEffect(() => {
    if (!ride?.id) return;
    setAutoPauseOn(readPref(RIDE_AUTOPAUSE_KEY));
    setVoiceOn(readPref(RIDE_VOICE_KEY));
    motion.current = emptyMotion();
  }, [ride?.id]);

  // App fechado no meio: o cronômetro contaria o tempo todo fora. Na volta, corta no último sinal.
  useEffect(() => {
    updateLiveRide(s => (s && !isPaused(s) && Date.now() - (s.updatedAt || s.startedAt) > AWAY_MS
      ? pauseRun(s, s.updatedAt || s.startedAt) : s));
  }, []);

  // Pedais salvos sem internet sobem ao abrir o app e quando a conexão volta.
  useEffect(() => {
    const flush = () => {
      flushPendingRides(user?.id).then(sent => { if (sent) toast(t('✅ Pedal salvo')); }).catch(err => console.error('flushPendingRides:', err));
    };
    flush();
    window.addEventListener('online', flush);
    return () => window.removeEventListener('online', flush);
  }, [user?.id, toast]);

  // Marca que o app está aberto (parado, o GPS não manda leitura).
  useEffect(() => {
    if (!running) return undefined;
    const id = setInterval(() => updateLiveRide(s => (s && !isPaused(s) ? { ...s, updatedAt: Date.now() } : s)), HEARTBEAT_MS);
    return () => clearInterval(id);
  }, [running, ride?.id]);

  useEffect(() => {
    if (!ride) return undefined;
    const warn = e => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [ride]);

  // Voz a cada 5 km. O primeiro valor visto só marca o ponto (recarregar não repete o aviso).
  const mark = ride ? Math.floor(ride.meters / VOICE_EVERY_M) : 0;
  const spoken = useRef({ id: null, mark: 0 });
  useEffect(() => {
    if (!ride) return;
    if (spoken.current.id !== ride.id) { spoken.current = { id: ride.id, mark }; return; }
    if (mark <= spoken.current.mark) return;
    spoken.current.mark = mark;
    if (!voiceOn) return;
    const seconds = Math.floor(elapsedMs(ride) / 1000);
    speak(t('{km} quilômetros em {min} minutos. Média de {v} quilômetros por hora.', {
      km: (mark * VOICE_EVERY_M) / 1000, min: Math.round(seconds / 60), v: Math.round(avgSpeed(ride.meters, seconds)),
    }));
  }, [ride?.id, mark]);

  // Pausa automática (corrida/autoPause.js): o GPS segue ligado para notar a volta.
  function handleSample(sample) {
    const cur = getLiveRide();
    if (!cur || (isPaused(cur) && !cur.autoPaused)) return;
    const step = motionStep(motion.current, sample, !!cur.autoPaused, cur.segmentStart ?? 0);
    motion.current = step.motion;
    if (step.action?.type === 'pause' && autoPauseOn) {
      updateLiveRide(s => autoPauseRun(s, step.action.at));
      buzz('pause');
    } else if (step.action?.type === 'resume') {
      updateLiveRide(s => autoResumeRun(s));
      buzz('resume');
    }
  }

  const geo = useGeoTracker({
    notifyTitle: t('Pedal em andamento'),
    maxSpeed: RIDE_MAX_SPEED_MS,
    active: (running || autoPaused) && geoSupported(),
    paused: autoPaused,
    baseMeters: ride?.meters || 0,
    onMeters: (meters, at) => updateLiveRide(s => setRideDistance(s, meters, at)),
    onFix: ({ lat, lon, jump, at, altitude, altitudeAccuracy }) => updateLiveRide(
      s => addRideAltitude(addRoutePoint(s, lat, lon, { jump, now: at }), altitude, altitudeAccuracy),
    ),
    onSample: handleSample,
  });
  const toggleAutoPause = () => {
    setAutoPauseOn(!autoPauseOn);
    writePref(RIDE_AUTOPAUSE_KEY, !autoPauseOn);
  };
  const toggleVoice = () => {
    setVoiceOn(!voiceOn);
    writePref(RIDE_VOICE_KEY, !voiceOn);
    if (voiceOn) cancelSpeech();
  };

  if (!ride) return null;

  if (finishingId === ride.id) return <RideFinish ride={ride} now={now} onBack={() => setFinishingId(null)} />;

  const totalS = Math.floor(elapsedMs(ride, now) / 1000);
  const paused = isPaused(ride);

  return (
    <div className="run-live bike-live" role="dialog" aria-modal="true" aria-label={t('Pedal em andamento')}>
      <BackGuard key={guardKey} onBlocked={() => { toast(t('🚴 Pedal em andamento — finalize para sair')); setGuardKey(k => k + 1); }} />
      <div className="run-live__top">
        <span className="run-live__brand">EAFIT · Bike</span>
        <div className="run-live__toggles">
          <button type="button" className="btn btn--ghost btn--sm" onClick={toggleVoice} aria-pressed={voiceOn}>
            {voiceOn ? t('🔊 Voz ligada') : t('🔇 Voz desligada')}
          </button>
          <button type="button" className="btn btn--ghost btn--sm" onClick={toggleAutoPause} aria-pressed={autoPauseOn}>
            {autoPauseOn ? t('Pausa auto ligada') : t('Pausa auto desligada')}
          </button>
        </div>
      </div>

      <div className={`run-live__clock${paused ? ' run-live__clock--paused' : ''}`} aria-live="off">{formatSpeed(currentSpeedKmh(ride, now))}</div>
      <div className="bike-live__unit">{t('km/h')}</div>
      {paused && <div className="run-live__paused" role="status">{t('Pausado')}</div>}

      <div className="run-live__stats bike-live__stats">
        <div className="run-live__stat">
          <span className="run-live__value">{formatKm1(ride.meters)}</span>
          <span className="run-live__label">{t('km')}</span>
        </div>
        <div className="run-live__stat">
          <span className="run-live__value">{formatClock(totalS)}</span>
          <span className="run-live__label">{t('em movimento')}</span>
        </div>
        <div className="run-live__stat">
          <span className="run-live__value">{formatSpeed(avgSpeed(ride.meters, totalS))}</span>
          <span className="run-live__label">{t('média km/h')}</span>
        </div>
        <div className="run-live__stat">
          <span className="run-live__value">{ride.elev ? `${Math.round(ride.elev.gain)} m` : '—'}</span>
          <span className="run-live__label">{t('subida')}</span>
        </div>
      </div>

      {ride.route?.some(seg => seg.length >= 2) && (
        <div className="run-live__route-preview"><RouteDrawing route={ride.route} width={320} height={160} /></div>
      )}

      <div className="run-live__gps">
        {autoPaused ? t('Pausa automática: volte a pedalar para continuar') : paused ? t('Pausado: o GPS está desligado') : gpsStatusText(geo.status, geo.accuracy)}
      </div>

      <div className="run-live__actions">
        {paused
          ? <button type="button" className="btn btn--primary run-live__btn" onClick={() => { buzz('resume'); updateLiveRide(s => resumeRun(s)); }}>{t('▶ Continuar')}</button>
          : <button type="button" className="btn btn--ghost run-live__btn" onClick={() => { buzz('pause'); updateLiveRide(s => pauseRun(s)); }}>{t('⏸ Pausar')}</button>}
        <button
          type="button" className="btn btn--primary run-live__btn run-live__finish"
          onClick={() => { buzz('done'); updateLiveRide(s => pauseRun(s)); setFinishingId(ride.id); }}
        >{t('⏹ Parar')}</button>
      </div>
    </div>
  );
}
