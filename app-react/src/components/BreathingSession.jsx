import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { getModalRoot } from '../lib/modalRoot';
import { useBackToClose } from '../hooks/useBackToClose';
import { useWakeLock } from '../hooks/useWakeLock';
import { playBreathCue, playWorkoutFinishedSound } from '../lib/sound';
import { speak, cancelSpeech } from '../lib/voice';
import { PHASE_LABELS, sessionSeconds, phaseAt, orbScale } from '../lib/breathing';
import { formatDuration } from '../lib/utils';

import { t } from '../lib/i18n';

// Sessão de respiração guiada: um círculo que cresce ao inspirar e diminui ao
// expirar, com a contagem de cada fase. O tempo conta pelo relógio (não por
// "ticks"), então pausar e voltar de outro app não desalinha. A sessão termina
// ao fim de um ciclo inteiro. stage: 'ready' → 'run' → 'done'
export default function BreathingSession({ technique, minutes, cues, voice = false, onClose, onFinished }) {
  useBackToClose(onClose);
  useWakeLock();
  const total = sessionSeconds(technique.pattern, minutes);
  const [stage, setStage] = useState('ready');
  const [paused, setPaused] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const clock = useRef({ base: 0, since: 0 }); // base: ms já contados; since: início do trecho atual
  const lastPhase = useRef(-1);
  const reported = useRef(false);

  useEffect(() => {
    document.body.classList.add('modal-open');
    return () => document.body.classList.remove('modal-open');
  }, []);

  const running = stage === 'run' && !paused;
  useEffect(() => {
    if (!running) return undefined;
    const id = setInterval(() => setElapsed(clock.current.base + (Date.now() - clock.current.since)), 100);
    return () => clearInterval(id);
  }, [running]);

  const state = phaseAt(technique.pattern, elapsed);
  const doneNow = stage === 'run' && elapsed >= total * 1000;

  useEffect(() => {
    if (!doneNow) return;
    if (cues) playWorkoutFinishedSound();
    setStage('done');
    if (!reported.current) { reported.current = true; onFinished(total); }
  }, [doneNow, cues, total, onFinished]);

  // Um aviso suave a cada troca de fase (som e, se ligada, a voz dizendo a fase).
  useEffect(() => {
    if (stage !== 'run' || !state || state.phase === lastPhase.current) return;
    lastPhase.current = state.phase;
    if (cues) playBreathCue(state.phase);
    if (voice) speak(PHASE_LABELS[state.phase], { rate: 0.85, pitch: 0.95 }).catch(() => {});
  }, [stage, state, cues, voice]);

  // Fecha calado: a fala pendente não pode continuar depois da sessão.
  useEffect(() => () => { cancelSpeech(); }, []);

  // Pausa também silencia a voz.
  useEffect(() => { if (paused) cancelSpeech(); }, [paused]);

  function begin() {
    clock.current = { base: 0, since: Date.now() };
    lastPhase.current = -1;
    setElapsed(0);
    setPaused(false);
    setStage('run');
  }

  function togglePause() {
    if (paused) {
      clock.current = { base: clock.current.base, since: Date.now() };
      setPaused(false);
    } else {
      clock.current = { base: clock.current.base + (Date.now() - clock.current.since), since: 0 };
      setElapsed(clock.current.base);
      setPaused(true);
    }
  }

  function stopEarly() {
    const spent = paused ? clock.current.base : clock.current.base + (Date.now() - clock.current.since);
    if (!reported.current && spent > 0) { reported.current = true; onFinished(spent / 1000); }
    onClose();
  }

  const label = state ? PHASE_LABELS[state.phase] : '';
  const scale = stage === 'run' && state ? orbScale(state.phase) : 0.55;
  const leftTotal = Math.max(0, Math.ceil(total - elapsed / 1000));

  return createPortal(
    <div className="mobility breath" role="dialog" aria-modal="true" aria-labelledby="breath-title">
      <div className="mobility__top">
        <span className="mobility__kicker" id="breath-title">{technique.emoji} {technique.name}</span>
        <button type="button" className="rating-modal__close" aria-label={t('Fechar')} onClick={stage === 'run' ? stopEarly : onClose}>✕</button>
      </div>

      {stage === 'ready' && (
        <div className="mobility__body">
          <p className="mobility__lead">{technique.desc}</p>
          <p className="mobility__cue">
            {t('Sente-se ou deite-se com conforto. Inspire pelo nariz e solte o ar devagar. Se sentir tontura, volte a respirar normalmente.')}
          </p>
          <p className="mobility__dose">{t('{min} min · {n} ciclos', { min: Math.round(total / 60) || 1, n: Math.round(total / technique.pattern.reduce((a, b) => a + b, 0)) })}</p>
          <button type="button" className="btn btn--primary btn--full" onClick={begin}>{t('▶ Começar')}</button>
        </div>
      )}

      {stage === 'run' && state && (
        <div className="mobility__body mobility__body--run">
          <div className="breath__stage" aria-live="polite">
            <div
              className="breath__orb"
              style={{ transform: `scale(${scale})`, transitionDuration: paused ? '0s' : `${state.length}s` }}
            >
              <span className="breath__count">{state.left}</span>
            </div>
          </div>
          <h2 className="mobility__name">{paused ? t('Pausado') : label}</h2>
          <p className="mobility__next">{t('Faltam {time}', { time: formatDuration(leftTotal * 1000) })}</p>
          <div className="mobility__controls">
            <button type="button" className="btn btn--outline btn--sm" onClick={togglePause}>
              {paused ? t('▶ Continuar') : t('⏸ Pausar')}
            </button>
            <button type="button" className="btn btn--ghost btn--sm" onClick={stopEarly}>{t('Encerrar')}</button>
          </div>
        </div>
      )}

      {stage === 'done' && (
        <div className="mobility__body">
          <div className="mobility__done" aria-hidden="true">🧘</div>
          <h2 className="mobility__name">{t('Sessão concluída!')}</h2>
          <p className="mobility__lead">{t('Você respirou por {min} min. Fique um instante em silêncio antes de voltar às suas coisas.', { min: Math.round(total / 60) || 1 })}</p>
          <button type="button" className="btn btn--primary btn--full" onClick={onClose}>{t('Fechar')}</button>
        </div>
      )}
    </div>,
    getModalRoot()
  );
}
