import { useEffect, useState } from 'react';
import { useAuth } from '../context/useAuth';
import { useWorkout } from '../context/useWorkout';
import { useToast } from '../context/useToast';
import { fetchProgressionSuggestion, fetchPlateauStatus, fetchExerciseSetsWithDates, doubleProgressionRule } from '../lib/records';
import { lastSessionSets } from '../lib/exerciseHistory';
import { parseTempo } from '../lib/tempo';
import { todayDate } from '../data/treinoData';
import ExerciseNote from './ExerciseNote';
import ExerciseHistory from './ExerciseHistory';
import ExerciseMuscle from './ExerciseMuscle';
import { fetchRecentDiscomfort } from '../lib/discomfort';
import { substituteExercise } from '../lib/workoutPlans';
import { logExerciseSwap } from '../lib/tracking';
import { getSaferAlternative } from '../data/workoutTemplates';
import { allSetsDone } from '../lib/workoutSets';
import { DiscomfortPanel } from './DiscomfortWidgets';
import { isCardioItem } from '../lib/cardio';
import { coachSuggest } from '../lib/coach';
import SetRow from './SetRow';
import { isIntensity, intensityLabel, intensityHint } from '../lib/intensity';
import TimedSetRow from './TimedSetRow';
import { isTimedItem } from '../lib/timedSets';
import WarmupSets from './WarmupSets';
import { warmupCount } from '../lib/warmup';
import CardioRow from './CardioRow';
import ExerciseDemo from './ExerciseDemo';
import ExerciseSwap from './ExerciseSwap';
import PlateCalc from './PlateCalc';
import { useAppConfig } from '../context/useAppConfig';
import { isFlagOn } from '../lib/appConfig';
import { goalFor } from '../lib/strengthGoals';
import { fmtDate } from '../lib/utils';
import { autoSuggestOn, weightUnit } from '../lib/trainingPrefs';
import { fmtLoad, unitLabel } from '../lib/units';
import { isBodyweight, isBodyweightName } from '../lib/bodyweight';
import { fetchLibrary, findLibraryRow } from '../lib/exerciseSwap';
import { pickAutoSuggestion, wasAutoFilled, markAutoFilled, hasSetInput } from '../lib/autoSuggest';

import { t, tEx, tReps, nSeries } from '../lib/i18n';
// hideName: o modo treino ao vivo já mostra nome/meta do exercício em
// destaque no próprio cabeçalho, então o bloco omite os dele.
export default function ExerciseBlock({ ex, day, bump, onRestStart, onSetDone, open, version, onToggleAll, onFillOthers, onApplySuggestion, onRepeatLast, onRestAdjust, started, hideName = false }) {
  const { user } = useAuth();
  const { refreshPlan, periodization } = useWorkout();
  const { config } = useAppConfig();
  const toast = useToast();
  const unit = weightUnit(user);
  const u = unitLabel(unit);
  const L = kg => fmtLoad(kg, unit);
  const [suggestion, setSuggestion] = useState(null);
  // A busca do histórico terminou (sem isso a dica de "primeira vez" piscaria durante o carregamento).
  const [suggestionDone, setSuggestionDone] = useState(false);
  const [plateau, setPlateau] = useState(null);
  // A busca de platô terminou (a carga automática espera: platô vale mais que a progressão).
  const [plateauDone, setPlateauDone] = useState(false);
  // Peso corporal (barra fixa, flexão…): pelo nome já; pela biblioteca assim que ela chega.
  const [bodyweight, setBodyweight] = useState(() => isBodyweightName(ex.nome));
  useEffect(() => {
    if (!user) return undefined;
    let cancelled = false;
    fetchLibrary()
      .then(library => { if (!cancelled) setBodyweight(isBodyweight(ex.nome, findLibraryRow(library, ex.nome))); })
      .catch(() => { /* sem a biblioteca vale o nome */ });
    return () => { cancelled = true; };
  }, [user, ex.nome]);
  // Séries da última sessão (antes de hoje), para "repetir o último treino".
  const [lastSets, setLastSets] = useState([]);
  const [discomfort, setDiscomfort] = useState(null);
  const [substituting, setSubstituting] = useState(false);
  const setCount = parseInt(ex.series, 10);
  const timed = isTimedItem(ex);

  useEffect(() => {
    if (!user || !open || !setCount || timed) return;
    let cancelled = false;
    const suggested = fetchProgressionSuggestion(user.id, ex.nome, ex.reps)
      .then(s => { if (!cancelled) { setSuggestion(s); setSuggestionDone(true); } return s; })
      .catch(err => { console.error('fetchProgressionSuggestion:', err); return null; });
    const stuck = fetchPlateauStatus(user.id, ex.nome, ex.reps)
      .then(p => { if (!cancelled) setPlateau(p); return p; })
      .catch(err => { console.error('fetchPlateauStatus:', err); return null; });
    stuck.then(() => { if (!cancelled) setPlateauDone(true); });
    fetchExerciseSetsWithDates(user.id, ex.nome)
      .then(sets => { if (!cancelled) setLastSets(lastSessionSets(sets, todayDate())); })
      .catch(err => console.error('lastSessionSets:', err));
    // No modo ao vivo (hideName) o treinador por voz também fala a sugestão,
    // logo depois de apresentar o exercício — só antes da primeira série (num
    // bi-set o bloco remonta a cada volta, e a sugestão não precisa se repetir).
    if (hideName && localStorage.getItem(`set_${day.dia}_${ex.nome}_1_done`) !== 'true') {
      Promise.all([suggested, stuck]).then(([s, p]) => { if (!cancelled) coachSuggest(s, p); });
    }
    // Duplica a mesma consulta que o DiscomfortPanel já faz internamente —
    // aqui só precisamos saber se dá pra mostrar o botão de troca de exercício,
    // sem acoplar os dois componentes.
    fetchRecentDiscomfort(user.id, ex.nome)
      .then(d => { if (!cancelled) setDiscomfort(d); })
      .catch(err => console.error('fetchRecentDiscomfort:', err));
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, open, setCount, timed, ex.nome, ex.reps, hideName]);

  // Carga automática (Perfil → Ajustes do treino): ao iniciar o treino, o exercício
  // aberto já recebe a sugestão. Uma vez por exercício por dia, e só se nada foi
  // digitado ou marcado ainda.
  useEffect(() => {
    if (!started || !suggestionDone || !plateauDone || !open || !setCount || timed || !onApplySuggestion || !autoSuggestOn(user)) return;
    if (wasAutoFilled(day.dia, ex.nome)) return;
    markAutoFilled(day.dia, ex.nome);
    if (hasSetInput(day.dia, ex.nome, setCount)) return;
    const pick = pickAutoSuggestion({ suggestion, plateau, ex });
    if (pick) onApplySuggestion(pick.carga, pick.reps, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [started, suggestionDone, plateauDone, open, suggestion, plateau]);

  if (!setCount) {
    return (
      <div className="ex-block">
        <div className="ex-block__header">
          <div className="ex-block__titles">
            <span className="ex-name">{tEx(ex.nome)}</span>
            <span className="ex-block__meta">{tReps(ex.reps)}</span>
          </div>
          {!hideName && <ExerciseDemo nome={ex.nome} tecnica={ex.tecnica} />}
        </div>
        {isCardioItem(ex) && <CardioRow ex={ex} day={day} bump={bump} started={started} />}
      </div>
    );
  }

  const alternative = getSaferAlternative(ex.nome, user?.user_metadata?.local, user?.user_metadata?.limitacoes);
  const showSwap = discomfort && ['forte', 'lesao'].includes(discomfort.severity) && alternative;

  async function handleSubstitute() {
    if (!ex.id || !alternative || substituting) return;
    setSubstituting(true);
    try {
      await substituteExercise(ex.id, {
        nome: alternative.nome, series: ex.series, reps: ex.reps,
        descanso: ex.descanso, tecnica: alternative.tecnica,
      });
      logExerciseSwap(ex.nome, alternative.nome, 'dor');
      toast(t('🔄 Trocado por {nome}', { nome: tEx(alternative.nome) }));
      await refreshPlan();
    } catch (err) {
      console.error('substituteExercise:', err);
      toast(t('⚠️ Erro ao trocar o exercício'));
    } finally {
      setSubstituting(false);
    }
  }

  const allDone = allSetsDone(ex, setCount, day.dia);
  // Aquecimento: carga de trabalho = a digitada na Série 1, senão a sugerida.
  const warmups = warmupCount(ex, day.exercicios.findIndex(e => e.nome === ex.nome));
  const workKg = localStorage.getItem(`set_${day.dia}_${ex.nome}_1_carga`) || plateau?.suggestedDeload || suggestion?.suggestedCarga || null;
  // Troca geral só pros exercícios de força do plano (não o pós-treino) que têm id.
  const canSwap = !!user && !!ex.id && day.exercicios.some(e => e.nome === ex.nome);
  // Peso corporal sem carga extra: não há quilos para subir pela dupla progressão.
  const bodyweightNoLoad = bodyweight && !(suggestion?.lastCarga ?? workKg);
  const rule = !timed && !bodyweightNoLoad ? doubleProgressionRule(ex.reps, suggestion?.lastCarga ?? workKg) : null;
  const tempo = parseTempo(ex.tecnica);
  const canRepeat = !!onRepeatLast && lastSets.length > 0;
  const goal = isFlagOn(config.flags, 'metas_carga') ? goalFor(user, ex.nome) : null;
  const warmupBlock = warmups > 0 ? (
    <>
      <WarmupSets key={`warm-${version}`} ex={ex} day={day} count={warmups} workKg={workKg} started={started} />
      {!workKg && suggestionDone && (
        <p className="ex-block__rule">{t('Sem histórico aqui: faça o aquecimento leve. Quando anotar a carga da Série 1, as cargas do aquecimento se ajustam.')}</p>
      )}
    </>
  ) : null;
  const repeatBtn = canRepeat ? (
    <button type="button" className="ex-block__apply-btn ex-block__repeat" disabled={!started} onClick={() => onRepeatLast(lastSets)}>
      {t('↩︎ Repetir o último treino')}
    </button>
  ) : null;
  const tools = (
    <>
      {isFlagOn(config.flags, 'anilhas') && <PlateCalc ex={ex} day={day} setCount={setCount} />}

      {user && (
        <div className="ex-block__tools">
          <ExerciseNote userId={user.id} nome={ex.nome} started={started} />
          <ExerciseHistory userId={user.id} nome={ex.nome} />
          <ExerciseMuscle userId={user.id} nome={ex.nome} />
        </div>
      )}
      {user && <DiscomfortPanel userId={user.id} exerciseName={ex.nome} toast={toast} />}
      {canSwap && <ExerciseSwap ex={ex} day={day} user={user} toast={toast} onSwapped={refreshPlan} onSwappedToday={bump} />}
    </>
  );
  // Uma dica principal por vez (platô/sugestão de carga, que ficam
  // no cabeçalho). As demais — meta da semana, faixa de reps, cadência, meta de
  // carga — vão para "Mais dicas", fechado; no modo ao vivo a intensidade não repete
  // (o modal já mostra). A semana leve fica à vista: muda o número de séries.
  const deloadLine = !timed && setCount > 0 && ex.deload ? (
    <p className="ex-block__intensity">{t('🌿 Semana leve: {series} (eram {m}), mesma carga e sem ir à falha', { series: nSeries(ex.series), m: ex.seriesPlanned })}</p>
  ) : null;
  const hints = (
    <>
      {periodization && !timed && setCount > 0 && !ex.deload && periodization.step && suggestion?.lastCarga ? (
        <p className="ex-block__intensity">{t('📈 Meta da semana {week}: {target} {u}', { week: periodization.week, target: L(suggestion.lastCarga + periodization.step), u })}</p>
      ) : null}
      {rule && !ex.deload && (
        <p className="ex-block__rule">{t('📐 Faixa {min}–{max}: bata {max} reps em todas as séries e suba {step} {u}', { min: rule.min, max: rule.max, step: L(rule.step), u })}</p>
      )}
      {bodyweight && (
        <p className="ex-block__rule">{t('🧍 Peso do corpo: deixe a carga vazia, ou anote o extra (+{u}, colete ou anilha) ou a ajuda da máquina (−{u}).', { u })}</p>
      )}
      {tempo && (
        <p className="ex-block__rule">{t('⏱ Cadência {label}: descer {down}s · pausa {bottom}s · subir {up}s', { label: tempo.label, down: tempo.down, bottom: tempo.bottom, up: tempo.up })}</p>
      )}
      {goal && (
        <p className="ex-block__goal">{t('🎯 Meta: {target} {u} até {data}', { target: L(goal.target), u, data: fmtDate(goal.by) })}</p>
      )}
    </>
  );
  const hasHints = !!(bodyweight || (periodization && !timed && !ex.deload && periodization.step && suggestion?.lastCarga) || (rule && !ex.deload) || tempo || goal);
  const intensityLine = isIntensity(ex.intensidade) ? (
    <p className="ex-block__intensity" title={intensityHint(ex.intensidade)}>⚡ {intensityLabel(ex.intensidade)} — {intensityHint(ex.intensidade)}</p>
  ) : null;
  return (
    <div className="ex-block">
      <div className="ex-block__header">
        <div className="ex-block__titles">
          {!hideName && (
            <>
              <span className="ex-name">{tEx(ex.nome)}</span>
              <span className="ex-block__meta">{timed ? t('{reps} · desc. {descanso}', { reps: tReps(ex.reps), descanso: ex.descanso }) : t('{reps} reps · desc. {descanso}', { reps: tReps(ex.reps), descanso: ex.descanso })}</span>
              <ExerciseDemo nome={ex.nome} tecnica={ex.tecnica} />
            </>
          )}
          {deloadLine}
          {!hideName && intensityLine}
          {plateau ? (
            <p className="ex-block__suggestion ex-block__suggestion--plateau">
              {t('⚠️ Estagnado há')} {plateau.sessionsStuck} {t('treinos em')} {L(plateau.lastCarga)}{u}
              {' '}<span className="ex-block__suggestion-hint">{t('— tente um deload pra {suggestedDeload}{u} ou troque o exercício', { suggestedDeload: L(plateau.suggestedDeload), u })}</span>
              {' '}<button type="button" className="ex-block__apply-btn" disabled={!started} onClick={() => onApplySuggestion(plateau.suggestedDeload, null)}>{t('🎯 Usar sugestão')}</button>
            </p>
          ) : !suggestion && suggestionDone && !workKg ? (
            <p className="ex-block__suggestion ex-block__suggestion--first">{t('💡 Primeira vez neste exercício: comece com uma carga leve e anote o que usou. Se sobrarem 2 ou 3 repetições na última série, a carga está boa.')}</p>
          ) : suggestion && (
            <p className="ex-block__suggestion">
              {suggestion.suggestedReps
                ? <>{t('💡 Sugestão: repita {suggestedCarga}{u}, mas tente {suggestedReps} reps', { suggestedCarga: L(suggestion.suggestedCarga), suggestedReps: suggestion.suggestedReps, u })}</>
                : <>{t('💡 Sugestão: {suggestedCarga}{u}', { suggestedCarga: L(suggestion.suggestedCarga), u })}{suggestion.easy && <> · {t('sobrou folga no último treino')}</>}</>}
              {' '}<span className="ex-block__suggestion-hint">{t('(última vez: {lastCarga}{u} × {lastReps} reps)', { lastCarga: L(suggestion.lastCarga), lastReps: suggestion.lastReps, u })}</span>
              {' '}<button type="button" className="ex-block__apply-btn" disabled={!started} onClick={() => onApplySuggestion(suggestion.suggestedCarga, suggestion.suggestedReps)}>{t('🎯 Usar sugestão')}</button>
            </p>
          )}
          {hasHints && (
            <details className="ex-block__more">
              <summary>{t('ⓘ Mais dicas')}</summary>
              {hints}
            </details>
          )}
        </div>
        <button
          type="button"
          className={`ex-block__mark-all${allDone ? ' ex-block__mark-all--done' : ''}`}
          disabled={!started} title={started ? undefined : t('Inicie o treino para registrar as séries')}
          onClick={onToggleAll}
        >
          {allDone ? t('✓ Todas') : t('Marcar todas')}
        </button>
      </div>

      {/* O aquecimento fica fechado até a pessoa querer (menos coisa na tela). */}
      {warmups > 0 && (
        <details className="ex-block__more">
          <summary>{t('🔥 Aquecimento ({series})', { series: nSeries(warmups) })}</summary>
          {warmupBlock}
        </details>
      )}

      <div className="ex-block__sets">
        {Array.from({ length: setCount }, (_, i) => i + 1).map(n => (timed
          ? <TimedSetRow key={`${n}-${version}`} ex={ex} n={n} day={day} bump={bump} onRestStart={onRestStart} onSetDone={onSetDone} started={started} />
          : <SetRow key={n} version={version} bodyweight={bodyweight} ex={ex} n={n} day={day} bump={bump} onRestStart={onRestStart} onSetDone={onSetDone} onFillOthers={onFillOthers} onRestAdjust={onRestAdjust} started={started} />
        ))}
      </div>

      {/* O que não é a série em si fica recolhido em "Mais", na lista e ao vivo. */}
      {(user || repeatBtn || isFlagOn(config.flags, 'anilhas')) && (
        <details className="ex-block__more">
          <summary>{t('⋯ Mais')}</summary>
          {repeatBtn}
          {tools}
        </details>
      )}
      {showSwap && (
        <button type="button" className="ex-block__swap-btn" disabled={substituting} onClick={handleSubstitute}>
          {substituting ? t('Trocando…') : t('🔄 Trocar por: {nome}', { nome: tEx(alternative.nome) })}
        </button>
      )}
    </div>
  );
}
