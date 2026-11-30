import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useAuth } from '../context/useAuth';
import { getModalRoot } from '../lib/modalRoot';
import { fmtDate, formatDuration, parseLocalDate } from '../lib/utils';
import { RATING_OPTIONS } from '../lib/ratingOptions';
import { compareExercise, fetchPreviousBests, fmtVolume } from '../lib/workoutHistory';
import { formatCardioSummary } from '../lib/cardio';
import { formatSeconds } from '../lib/timedSets';
import { useBackToClose } from '../hooks/useBackToClose';

import { setExtras } from '../lib/intensity';
import { useToast } from '../context/useToast';
import { todayDate } from '../data/treinoData';
import { canEditSession, isEditableExercise, initialDrafts, buildEdits, saveSessionEdits, draftKey } from '../lib/sessionEdit';
import { strengthCalories, weightFromMeta } from '../lib/calories';
import { t, locale, tEx } from '../lib/i18n';
function fmtKg(n) {
  return `${n.toLocaleString(locale, { maximumFractionDigits: 1 })}kg`;
}

function TrendBadge({ cmp }) {
  if (cmp.trend === 'none') return null;
  if (cmp.trend === 'new') return <span className="trend trend--new">{t('novo')}</span>;
  const since = `vs ${fmtDate(cmp.previous.date)}`;
  if (cmp.trend === 'same') return <span className="trend trend--same" title={since}>{t('= igual')}</span>;
  const text = cmp.deltaCarga !== 0
    ? `${cmp.deltaCarga > 0 ? '+' : ''}${fmtKg(cmp.deltaCarga)}`
    : `${cmp.deltaReps > 0 ? '+' : ''}${cmp.deltaReps} rep${Math.abs(cmp.deltaReps) === 1 ? '' : 's'}`;
  return (
    <span className={`trend trend--${cmp.trend}`} title={since}>
      {cmp.trend === 'up' ? '▲' : '▼'} {text}
    </span>
  );
}

// onSaved: a página recarrega o mês depois de uma correção (✏️ Editar só aparece com ele,
// em treinos de dias anteriores a hoje — ver lib/sessionEdit.js).
export default function SessionDetailModal({ session, onClose, onSaved = null }) {
  useBackToClose(onClose);
  const { user } = useAuth();
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const [drafts, setDrafts] = useState({});
  const [saving, setSaving] = useState(false);
  const canEdit = !!onSaved && canEditSession(session, todayDate());

  function startEdit() {
    setDrafts(initialDrafts(session));
    setEditing(true);
  }
  const setDraft = (nome, n, patch) => setDrafts(d => ({ ...d, [draftKey(nome, n)]: { ...d[draftKey(nome, n)], ...patch } }));

  async function handleSave() {
    if (saving) return;
    const { rows, error } = buildEdits(session, drafts);
    if (error) {
      toast(error.field === 'carga'
        ? t('Confira a carga de {nome}, série {n}.', { nome: tEx(error.nome), n: error.n })
        : t('Confira as repetições de {nome}, série {n}.', { nome: tEx(error.nome), n: error.n }));
      return;
    }
    if (!rows.length) { setEditing(false); return; }
    setSaving(true);
    try {
      await saveSessionEdits(rows);
      toast(t('✅ Treino corrigido'));
      setEditing(false);
      await onSaved();
    } catch (err) {
      console.error('saveSessionEdits:', err);
      toast(t('⚠️ Não consegui salvar a correção'));
    } finally {
      setSaving(false);
    }
  }
  const [previous, setPrevious] = useState(null);
  const rating = RATING_OPTIONS.find(o => o.value === session.rating);
  const weight = weightFromMeta(user?.user_metadata);
  const kcal = strengthCalories(session, weight);

  useEffect(() => {
    document.body.classList.add('modal-open');
    return () => document.body.classList.remove('modal-open');
  }, []);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    const names = session.exercises.filter(e => e.best).map(e => e.nome);
    fetchPreviousBests(user.id, names, session.date)
      .then(map => { if (!cancelled) setPrevious(map); })
      .catch(err => {
        console.error('fetchPreviousBests:', err);
        if (!cancelled) setPrevious(new Map());
      });
    return () => { cancelled = true; };
  }, [user, session]);

  const longDate = parseLocalDate(session.date).toLocaleDateString(locale, { weekday: 'long', day: '2-digit', month: 'long' });
  const title = longDate.charAt(0).toUpperCase() + longDate.slice(1);

  return createPortal(
    <div className="summary-modal" role="dialog" aria-modal="true" aria-labelledby="session-detail-title">
      <div className="summary-modal__backdrop" onClick={onClose} />
      <div className="summary-modal__panel">
        <div className="summary-modal__header">
          <div>
            <h2 className="summary-modal__title" id="session-detail-title">{t('{v1} Treino de {dayOfWeek}', { v1: session.completed ? '✅' : '⏳', dayOfWeek: session.dayOfWeek })}</h2>
            <p className="summary-modal__subtitle">{title}</p>
          </div>
          <button type="button" className="summary-modal__close" aria-label={t('Fechar')} onClick={onClose}>✕</button>
        </div>

        <div className="summary-modal__body">
          <div className="summary-stats">
            <div className="stat-card">
              <span className="stat-card__value">{session.durationSeconds ? formatDuration(session.durationSeconds * 1000) : '–'}</span>
              <span className="stat-card__label">{t('Duração')}</span>
            </div>
            <div className="stat-card">
              <span className="stat-card__value">{session.doneSets}</span>
              <span className="stat-card__label">{t('Séries concluídas')}</span>
            </div>
            <div className="stat-card">
              <span className="stat-card__value">{session.volume ? fmtVolume(session.volume) : '–'}</span>
              <span className="stat-card__label">{t('Volume (kg × reps)')}</span>
            </div>
            {kcal && (
              <div className="stat-card">
                <span className="stat-card__value">{`~${kcal}`}</span>
                <span className="stat-card__label">{t('kcal queimadas')}</span>
              </div>
            )}
            <div className="stat-card">
              <span className="stat-card__value">{rating ? rating.label : '–'}</span>
              <span className="stat-card__label">{t('Avaliação')}</span>
            </div>
          </div>

          {!weight && session.durationSeconds > 0 && (
            <p className="session-notes">{t('Informe seu peso no Perfil para ver as calorias queimadas.')}</p>
          )}

          {session.notes && (
            <div className="summary-section">
              <div className="summary-section__title">{t('Notas')}</div>
              <p className="session-notes">{session.notes}</p>
            </div>
          )}

          <div className="summary-section">
            <div className="summary-section__title">{t('Exercícios')}</div>
            {session.exercises.length === 0 ? (
              <p className="session-notes">{t('Nenhuma série registrada nesse treino.')}</p>
            ) : (
              <div className="summary-table">
                {session.exercises.map(ex => (
                  <div className="summary-table__row" key={ex.nome}>
                    <div className="session-ex__head">
                      <div className="summary-table__name">{tEx(ex.nome)}</div>
                      {previous === null
                        ? (ex.best && <span className="trend trend--loading" aria-label={t('Comparando…')}>…</span>)
                        : <TrendBadge cmp={compareExercise(ex.best, previous.get(ex.nome))} />}
                    </div>
                    {editing && isEditableExercise(ex) ? (
                      <div className="session-edit">
                        {ex.sets.map(s => {
                          const d = drafts[draftKey(ex.nome, s.n)] || { carga: '', reps: '', done: false };
                          return (
                            <div className="session-edit__row" key={s.n}>
                              <span className="session-edit__label">{t('Série {n}', { n: s.n })}</span>
                              <input
                                className="input input--sm" type="text" inputMode="text" placeholder="kg" autoComplete="off" value={d.carga}
                                aria-label={t('Carga em kg, {nome}, série {n}', { nome: tEx(ex.nome), n: s.n })}
                                onChange={e => setDraft(ex.nome, s.n, { carga: e.target.value })}
                              />
                              <input
                                className="input input--sm" type="text" inputMode="numeric" placeholder="reps" autoComplete="off" value={d.reps}
                                aria-label={t('Repetições, {nome}, série {n}', { nome: tEx(ex.nome), n: s.n })}
                                onChange={e => setDraft(ex.nome, s.n, { reps: e.target.value })}
                              />
                              <button
                                type="button" className={`set-row__check${d.done ? ' set-row__check--done' : ''}`} aria-pressed={d.done}
                                aria-label={t('Série {n} de {nome} concluída', { n: s.n, nome: tEx(ex.nome) })}
                                onClick={() => setDraft(ex.nome, s.n, { done: !d.done })}
                              >✓</button>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                    <div className="summary-table__sets">
                      {ex.sets.map(s => (
                        <span key={s.n} className={`summary-table__chip${s.done ? ' summary-table__chip--done' : ''}`}>
                          {ex.cardio ? (formatCardioSummary(s.duracao, s.distancia) || '–') : ex.timed ? (formatSeconds(s.duracaoS) || '–') + (s.carga === null ? '' : ` · ${fmtKg(s.carga)}`) : <>{s.reps ?? '–'}× {s.carga === null ? '–kg' : fmtKg(s.carga)}{setExtras(s.rir, s.tipo).map(x => ` · ${x}`).join('')}</>}
                        </span>
                      ))}
                    </div>
                    )}
                  </div>
                ))}
              </div>
            )}
            {previous !== null && session.exercises.some(e => e.best) && (
              <p className="session-hint">{t('▲▼ comparam a melhor série de cada exercício com a última vez que você o fez.')}</p>
            )}
          </div>
        </div>

        <div className="summary-modal__footer">
          {editing ? (
            <>
              <button type="button" className="btn btn--outline btn--full" disabled={saving} onClick={() => setEditing(false)}>{t('Cancelar')}</button>
              <button type="button" className="btn btn--primary btn--full" disabled={saving} onClick={handleSave}>{saving ? t('Salvando…') : t('Salvar correção')}</button>
            </>
          ) : (
            <>
              {canEdit && session.exercises.some(isEditableExercise) && (
                <button type="button" className="btn btn--outline btn--full" onClick={startEdit}>{t('✏️ Corrigir este treino')}</button>
              )}
              <button type="button" className="btn btn--primary btn--full" onClick={onClose}>{t('Fechar')}</button>
            </>
          )}
        </div>
      </div>
    </div>,
    getModalRoot()
  );
}
