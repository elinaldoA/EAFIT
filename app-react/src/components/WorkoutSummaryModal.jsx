import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { getModalRoot } from '../lib/modalRoot';
import { formatDuration } from '../lib/utils';
import { getMuscleGroupsForDay } from '../data/treinoData';
import { renderWorkoutSummaryCard, shareWorkoutSummary } from '../lib/shareCard';
import { useToast } from '../context/useToast';
import BodyAvatar from './BodyAvatar';
import PushPrompt from './PushPrompt';
import WorkoutPhotoShare from './WorkoutPhotoShare';
import FriendsPrompt from './FriendsPrompt';
import BreathingButton from './BreathingButton';
import { RATING_OPTIONS } from '../lib/ratingOptions';
import { formatCardioSummary } from '../lib/cardio';
import { formatSeconds } from '../lib/timedSets';
import { useBackToClose } from '../hooks/useBackToClose';
import { useAuth } from '../context/useAuth';
import { readWorkoutHeartRate } from '../lib/nativeHealth';
import { weightUnit } from '../lib/trainingPrefs';
import { kgToUnit, unitLabel } from '../lib/units';
import { fetchStreak } from '../lib/workoutStreak';

import { t, locale, tEx, tFoco } from '../lib/i18n';
export default function WorkoutSummaryModal({ summary: baseSummary, onClose, onRate }) {
  useBackToClose(onClose);
  const { user } = useAuth();
  // A sequência de dias chega depois (uma consulta leve) e entra nos cartões; sem rede, saem sem ela.
  const [streak, setStreak] = useState(0);
  const pauses = user?.user_metadata?.pauses;
  const userId = user?.id;
  useEffect(() => {
    let cancelled = false;
    fetchStreak(userId, pauses).then(n => { if (!cancelled) setStreak(n); });
    return () => { cancelled = true; };
  }, [userId, pauses]);
  const summary = useMemo(() => (streak ? { ...baseSummary, streak } : baseSummary), [baseSummary, streak]);
  const { day, durationMs, volume, weekDone, weekTotal, exercises, totalSetsDone, totalPlannedSets, kcal } = summary;
  const activeGroups = getMuscleGroupsForDay(day);
  const weekPct = weekTotal ? Math.min(100, (weekDone / weekTotal) * 100) : 0;
  const toast = useToast();
  const unit = weightUnit(user);
  const u = unitLabel(unit);
  const inUnit = kg => (kgToUnit(kg, unit) ?? kg);
  const [sharing, setSharing] = useState(false);
  const [photoOpen, setPhotoOpen] = useState(false);
  const [rating, setRating] = useState(() => {
    const stored = localStorage.getItem(`treino_${day.dia}_rating`);
    return stored ? Number(stored) : null;
  });

  // Frequência cardíaca do treino (relógio ligado ao Health Connect, só no app Android).
  // Lida no aparelho e só mostrada aqui: não é guardada nem enviada.
  const [heartRate, setHeartRate] = useState(null);
  useEffect(() => {
    let cancelled = false;
    const end = Date.now();
    readWorkoutHeartRate(end - (durationMs || 0), end)
      .then(hr => { if (!cancelled) setHeartRate(hr); })
      .catch(() => {});
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Card desenhado já ao abrir: no toque o share nativo sai na hora, ainda
  // dentro do gesto do usuário (lib/shareCard.js).
  const cardRef = useRef(null);
  useEffect(() => {
    cardRef.current = renderWorkoutSummaryCard(summary).catch(() => null);
  }, [summary]);

  useEffect(() => {
    document.body.classList.add('modal-open');
    return () => document.body.classList.remove('modal-open');
  }, []);

  function handleRate(value) {
    setRating(value);
    localStorage.setItem(`treino_${day.dia}_rating`, value);
    onRate(value);
  }

  async function handleShare() {
    if (sharing) return;
    setSharing(true);
    try {
      const result = await shareWorkoutSummary(summary, cardRef.current);
      if (result === 'downloaded') toast(t('🖼️ Imagem baixada'));
    } catch (err) {
      if (err?.name !== 'AbortError') {
        console.error('shareWorkoutSummary:', err);
        toast(t('⚠️ Erro ao gerar imagem de compartilhamento'));
      }
    } finally {
      setSharing(false);
    }
  }

  return (
    <>
      {createPortal(
        <div className="summary-modal" role="dialog" aria-modal="true">
          <div className="summary-modal__backdrop" onClick={onClose} />
          <div className="summary-modal__panel">
            <div className="summary-modal__header">
              <div>
                <h2 className="summary-modal__title">{t('🏁 Resumo do treino')}</h2>
                <p className="summary-modal__subtitle">{t(day.dia)} · {tFoco(day.foco)}</p>
              </div>
              <button type="button" className="summary-modal__close" aria-label={t('Fechar')} onClick={onClose}>✕</button>
            </div>

            <div className="summary-modal__body">
              <div className="summary-section">
                <div className="summary-section__title" id="summary-rating-title">{t('Como foi esse treino?')}</div>
                {/* As cinco notas direto no resumo: antes um botão abria outra janela por cima só para isso. */}
                <div className="summary-rating" role="radiogroup" aria-labelledby="summary-rating-title">
                  {RATING_OPTIONS.map(opt => (
                    <button
                      key={opt.value} type="button" role="radio" aria-checked={rating === opt.value}
                      className={`summary-rating__opt${rating === opt.value ? ' summary-rating__opt--on' : ''}`}
                      onClick={() => handleRate(opt.value)}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <PushPrompt />

              <div className="summary-stats">
                <div className="stat-card">
                  <span className="stat-card__value">{formatDuration(durationMs)}</span>
                  <span className="stat-card__label">{t('Duração')}</span>
                </div>
                <div className="stat-card">
                  <span className="stat-card__value">{inUnit(volume || 0).toLocaleString(locale)}{u}</span>
                  <span className="stat-card__label">{t('Volume')}</span>
                </div>
                <div className="stat-card">
                  <span className="stat-card__value">{totalSetsDone}/{totalPlannedSets}</span>
                  <span className="stat-card__label">{t('Séries concluídas')}</span>
                </div>
                <div className="stat-card">
                  <span className="stat-card__value">{exercises.length}</span>
                  <span className="stat-card__label">{t('Exercícios')}</span>
                </div>
                {heartRate && (
                  <div className="stat-card">
                    <span className="stat-card__value">{heartRate.avg}<small> bpm</small></span>
                    <span className="stat-card__label">{t('FC média · máx {max}', { max: heartRate.max })}</span>
                  </div>
                )}
                {kcal && (
                  <div className="stat-card">
                    <span className="stat-card__value">{`~${kcal}`}</span>
                    <span className="stat-card__label">{t('kcal queimadas')}</span>
                  </div>
                )}
              </div>

              <div className="summary-section">
                <div className="summary-section__title">{t('Meta da semana')}</div>
                <div className="progress-card">
                  <div className="progress-card__row">
                    <span className="progress-card__label">{t('Treinos concluídos')}</span>
                    <span className="progress-card__count">{weekDone}/{weekTotal}</span>
                  </div>
                  <div className="progress-card__bar">
                    <div className="progress-card__fill" style={{ width: `${weekPct}%` }} />
                  </div>
                </div>
              </div>

              <FriendsPrompt myWeek={weekDone} />

              <BreathingButton technique="relax" minutes={3} label={t('🧘 Relaxar 3 min (respiração pós-treino)')} />

              <div className="summary-section">
                <div className="summary-section__title">{t('Músculos trabalhados')}</div>
                <BodyAvatar activeGroups={activeGroups} />
              </div>

              {exercises.length > 0 && (
                <div className="summary-section">
                  <div className="summary-section__title">{t('Detalhes das séries')}</div>
                  <div className="summary-table">
                    {exercises.map(ex => (
                      <div className="summary-table__row" key={ex.nome}>
                        <div className="summary-table__name">{tEx(ex.nome)}</div>
                        <div className="summary-table__sets">
                          {ex.sets.map(s => (
                            <span key={s.n} className={`summary-table__chip${s.done ? ' summary-table__chip--done' : ''}`}>
                              {ex.cardio ? (formatCardioSummary(s.duracao, s.distancia) || '–') : ex.timed ? (formatSeconds(s.duracaoS) || '–') : <>{s.reps ?? '–'}× {s.carga != null ? inUnit(s.carga) : '–'}{u}</>}
                            </span>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="summary-modal__footer">
              <button type="button" className="btn btn--outline btn--full" disabled={sharing} onClick={handleShare}>
                {sharing ? t('Gerando imagem…') : t('📤 Compartilhar treino')}
              </button>
              <button type="button" className="btn btn--outline btn--full" onClick={() => setPhotoOpen(true)}>{t('📸 Compartilhar com foto')}</button>
              <button type="button" className="btn btn--primary btn--full" onClick={onClose}>{t('Fechar')}</button>
            </div>
          </div>
        </div>,
        getModalRoot()
      )}
      {photoOpen && <WorkoutPhotoShare summary={summary} onClose={() => setPhotoOpen(false)} />}
    </>
  );
}
