import { useEffect, useRef, useState } from 'react';
import { todayName, todayDate } from '../data/treinoData';
import { useAuth } from '../context/useAuth';
import { useWorkout } from '../context/useWorkout';
import { useToast } from '../context/useToast';
import { useAppConfig } from '../context/useAppConfig';
import { isFlagOn } from '../lib/appConfig';
import { toDateStr } from '../lib/utils';
import { countSets, gatherExerciseDetails } from '../lib/workoutSets';
import RestTimer from '../components/RestTimer';
import PlanEditorModal from '../components/PlanEditorModal';
import WorkoutSummaryModal from '../components/WorkoutSummaryModal';
import AppRatingModal from '../components/AppRatingModal';
import { noteWorkoutFinished } from '../lib/appRating';
import SurveyPrompt from '../components/SurveyPrompt';
import { fetchPendingSurvey } from '../lib/surveys';
import DayCard from '../components/WorkoutDayCard';
import PauseBanner from '../components/PauseBanner';
import DailyCheckin from '../components/DailyCheckin';
import FirstSteps from '../components/FirstSteps';
import FirstWorkoutWelcome from '../components/FirstWorkoutWelcome';
import AbandonedWorkout from '../components/AbandonedWorkout';
import PushPrompt from '../components/PushPrompt';
import { hasWelcomeWorkout, clearWelcomeWorkout } from '../lib/welcomeWorkout';
import { findAbandonedDay, dropLocalTimer } from '../lib/abandonedWorkout';
import NamePrompt from '../components/NamePrompt';
import { isNewAccount } from '../lib/firstSteps';
import { pickFirstWorkoutDay } from '../lib/firstWorkout';
import PersonalMessages from '../components/PersonalMessages';
import MyAppointments from '../components/MyAppointments';
import { syncCoachPrefs } from '../lib/coach';
import QuickWorkoutModal from '../components/QuickWorkoutModal';
import ImportWorkoutsModal from '../components/ImportWorkoutsModal';
import TodayCard from '../components/TodayCard';
import WeekProgressCard from '../components/WeekProgressCard';
import TodayExercises from '../components/TodayExercises';
import { useWorkoutReset } from '../hooks/useWorkoutReset';
import { applyDaySwaps } from '../lib/daySwap';
import { applyPeriodization } from '../lib/periodization';
import { fetchCheckins } from '../lib/checkin';
import { trainingLoad } from '../lib/trainingLoad';
import { readinessFromCheckins, readDeloadOverride, setDeloadOverride } from '../lib/readiness';
import { estimateMinutes, fitDayToTime, readQuickChoice, saveQuickChoice, QUICK_OPTIONS } from '../lib/quickWorkout';
import { trackFeature } from '../lib/tracking';
import { travelDay, isTravelOn, setTravel } from '../lib/travelWorkout';
import { activePause, addDays } from '../lib/pause';
import { fetchLibraryMap, weekMuscleProgress } from '../lib/muscleVolume';
import {
  fetchRecentSets, buildTrainingCoach, sorePlannedMuscles, exerciseReadings, missedDays, weekBehind,
  weekVolume, hardWeekStreak, deloadStatus,
} from '../lib/trainingCoach';
import TrainingCoach from '../components/TrainingCoach';

import { t } from '../lib/i18n';
export default function TreinoPage() {
  const { user } = useAuth();
  const { config } = useAppConfig();
  const { dataVersion, syncStatus, syncNow, periodization, activePlanDays, planExpired, planByTrainer, planStartDate, planEndDate, saveWorkoutRating, saveWorkoutStatus, saveWorkoutTimer, refreshPlan } = useWorkout();
  const toast = useToast();
  const loading = syncStatus === 'loading';
  const [_tick, setTick] = useState(0);
  const bump = () => setTick(t => t + 1);
  const [restSession, setRestSession] = useState(null);
  const restKey = useRef(0);
  const [showPlanEditor, setShowPlanEditor] = useState(false);
  const [summary, setSummary] = useState(null);
  const [liveDay, setLiveDay] = useState(null);
  // Exercício tocado na lista "Exercícios de hoje" (índice no dia); null = o primeiro pendente.
  const [liveStart, setLiveStart] = useState(null);
  const [askAppRating, setAskAppRating] = useState(false);
  const [survey, setSurvey] = useState(null);
  const [showQuick, setShowQuick] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [welcome, setWelcome] = useState(() => hasWelcomeWorkout(user?.id));
  // Muda quando um treino em aberto é resolvido: os dias releem o aparelho.
  const [dayEpoch, setDayEpoch] = useState(0);
  const [pushOffered, setPushOffered] = useState(false);
  const [checkin, setCheckin] = useState(null);
  const [history, setHistory] = useState(null); // { sets, libMap } das últimas semanas
  const [recentCheckins, setRecentCheckins] = useState([]); // check-ins dos últimos dias, para a prontidão

  // Fechou o resumo do treino: bom momento pra pedir a avaliação do app.
  function handleSummaryClose() {
    setSummary(null);
    if (noteWorkoutFinished() && isFlagOn(config.flags, 'avaliar_app')) setAskAppRating(true);
  }

  // Traz as preferências do treinador por voz da conta para este aparelho.
  useEffect(() => { syncCoachPrefs(user); }, [user]);

  // Histórico recente para o assistente do dia; recarrega quando o treino sincroniza.
  useEffect(() => {
    if (!user?.id) return undefined;
    let active = true;
    Promise.all([fetchRecentSets(user.id), fetchLibraryMap(user.id)])
      .then(([sets, libMap]) => { if (active) setHistory({ sets, libMap }); })
      .catch(err => console.error('fetchRecentSets:', err));
    return () => { active = false; };
  }, [user?.id, dataVersion]);

  // Check-ins recentes (energia e sono): vários dias ruins seguidos sugerem uma semana leve.
  const checkinOn = isFlagOn(config.flags, 'checkin_diario');
  useEffect(() => {
    if (!user?.id || !checkinOn) return undefined;
    let active = true;
    fetchCheckins(user.id, addDays(todayDate(), -6))
      .then(rows => { if (active) setRecentCheckins(rows); })
      .catch(err => console.error('fetchCheckins:', err));
    return () => { active = false; };
  }, [user?.id, checkinOn, checkin]);

  // Pesquisa do painel (NPS etc.): uma de cada vez, um pouco depois de abrir.
  useEffect(() => {
    if (!user?.id) return undefined;
    let active = true;
    const timer = setTimeout(() => {
      fetchPendingSurvey().then(s => { if (active && s) setSurvey(s); });
    }, 2500);
    return () => { active = false; clearTimeout(timer); };
  }, [user?.id]);

  function handleQuickChoice(minutes) {
    saveQuickChoice(fullToday.dia, minutes);
    if (minutes) {
      trackFeature('quick_workout');
      toast(t('⏱ Treino de hoje ajustado para {m} min', { m: minutes }));
    } else {
      toast(t('Treino completo de volta'));
    }
    setShowQuick(false);
    bump();
  }

  // RIR anotado depois do ✓: encurta ou alonga o descanso que está rodando.
  function handleRestAdjust(delta) {
    setRestSession(s => (s ? { ...s, adjust: { id: (s.adjust?.id || 0) + 1, delta } } : s));
  }

  function handleRestStart(label, seconds) {
    restKey.current += 1;
    setRestSession({ key: restKey.current, label, seconds });
  }

  const workDays = activePlanDays.filter(d => d.dia !== 'Sábado' && d.dia !== 'Domingo' && d.foco !== 'Descanso Total');
  const done = workDays.filter(d => localStorage.getItem(`treino_${d.dia}`) === 'true').length;
  const total = workDays.length;
  // Treino no tempo disponível (lib/quickWorkout.js): só o dia de hoje muda,
  // e só nesta tela — o plano salvo continua o mesmo.
  const quickOn = isFlagOn(config.flags, 'treino_rapido');
  // Semana leve pedida pelo check-in (lib/readiness.js): reduz as séries como a do plano,
  // a menos que o plano já esteja em semana leve.
  const checkinDeload = checkinOn && !periodization?.deload && readDeloadOverride(todayDate());
  const sourceDays = checkinDeload ? applyPeriodization(activePlanDays, { deload: true }) : activePlanDays;
  const fullToday = sourceDays.find(d => d.dia === todayName());
  // Modo viagem (lib/travelWorkout.js) substitui o dia de hoje; o enxugamento não se aplica a ele.
  const travel = !!fullToday && isTravelOn(fullToday.dia);
  const quickMinutes = quickOn && fullToday && !travel ? readQuickChoice(fullToday.dia) : null;
  // Treino que já cabe no menor tempo não tem o que enxugar: sem o link (ele abria
  // uma janela só para dizer isso). Já enxugado, o link segue para voltar ao completo.
  const canQuick = quickOn && !travel && !!fullToday && (!!quickMinutes || QUICK_OPTIONS.some(m => m < estimateMinutes(fullToday)));
  // Trocas só de hoje (lib/daySwap.js) entram depois do enxugamento por tempo.
  const today = applyDaySwaps(travel ? travelDay(fullToday, user?.user_metadata) : quickMinutes ? fitDayToTime(fullToday, quickMinutes).day : fullToday);
  const planDays = sourceDays.map(d => (d === fullToday ? today : d));
  const todaySets = today ? countSets(gatherExerciseDetails(today)) : { done: 0, total: 0 };
  const todayDone = today && localStorage.getItem(`treino_${today.dia}`) === 'true';
  const isDayDone = dia => localStorage.getItem(`treino_${dia}`) === 'true';

  const handleReset = useWorkoutReset({ user, activePlanDays, bump, toast, syncNow });

  const todayStr = todayDate();
  const missed = missedDays(activePlanDays, todayStr, isDayDone, user?.created_at ? toDateStr(new Date(user.created_at)) : null);
  const missedSet = new Set(missed.map(d => d.dia));
  const hardWeeks = history ? hardWeekStreak(history.sets, todayStr) : null;
  const deload = checkinDeload ? { active: true, weeksAway: 0, source: 'checkin' } : deloadStatus({ periodization, hardWeeks });
  const load = history ? trainingLoad(history.sets, todayStr) : null;
  const readiness = checkinOn ? readinessFromCheckins(recentCheckins, todayStr) : null;
  const volume = history ? weekVolume(history.sets, todayStr) : null;
  // Só com histórico anterior à semana (mesma regra do assistente): na primeira semana tudo estaria "atrás".
  const muscles = history && history.sets.some(s => s.workout_date < addDays(todayStr, -6))
    ? weekMuscleProgress(planDays, history.sets, todayStr, history.libMap) : [];
  const todayHasSets = todaySets.total > 0;
  // Primeiro treino de quem acabou de chegar: se hoje é descanso no plano, oferece o próximo dia.
  const firstDay = history && history.sets.length === 0 && isNewAccount(user)
    ? pickFirstWorkoutDay(activePlanDays, todayName(), d => countSets(gatherExerciseDetails(d)).total > 0)
    : null;
  const startFirst = firstDay ? () => { trackFeature('first_workout_start'); setLiveDay(firstDay.dia); } : null;
  function closeWelcome() {
    clearWelcomeWorkout(user?.id);
    setWelcome(false);
  }
  const welcomeOpen = welcome && !loading && !!startFirst;
  const abandoned = !loading && !liveDay ? findAbandonedDay(planDays) : null;
  function resolveAbandoned(action) {
    const { dia } = abandoned;
    trackFeature(`treino_aberto_${action}`);
    dropLocalTimer(dia);
    if (action === 'salvar') {
      localStorage.setItem(`treino_${dia}`, 'true');
      saveWorkoutStatus(dia, true);
      toast(t('✅ Treino marcado!'));
    } else {
      saveWorkoutTimer(dia, { startedAt: null, finishedAt: null, durationSeconds: null });
    }
    setDayEpoch(n => n + 1);
    if (action === 'recomecar') setLiveDay(dia);
  }
  const coach = history && !planExpired && !activePause(user?.user_metadata || {}, todayStr)
    ? buildTrainingCoach({
        today: today && { hasSets: todayHasSets, done: todayDone, started: todaySets.done > 0, quick: !!quickMinutes || travel },
        checkin,
        sore: today && todayHasSets ? sorePlannedMuscles(today, history.sets, todayStr, history.libMap) : [],
        readings: today && todayHasSets ? exerciseReadings(today, history.sets, todayStr) : null,
        missed,
        behind: weekBehind(activePlanDays, history.sets, todayStr, history.libMap),
        hardWeeks,
        deload,
        readiness,
        load,
      })
    : null;
  const coachEl = (
    <TrainingCoach
      coach={coach}
      onQuick={quickOn && fullToday && !travel ? () => handleQuickChoice(30) : null}
      onCatchup={dia => { trackFeature('treino_recuperado'); setLiveDay(dia); }}
      onDeload={() => { setDeloadOverride(true, todayStr); trackFeature('semana_leve_checkin'); toast(t('🌿 Semana leve ativada')); bump(); }}
      onUndoDeload={() => { setDeloadOverride(false, todayStr); toast(t('Volume normal de volta')); bump(); }}
    />
  );

  return (
    <section id="page-treino" className="page active">
      <PauseBanner />
      {abandoned && (
        <AbandonedWorkout
          day={abandoned} setsDone={countSets(gatherExerciseDetails(abandoned)).done}
          onSave={() => resolveAbandoned('salvar')}
          onRestart={() => resolveAbandoned('recomecar')}
          onDiscard={() => resolveAbandoned('descartar')}
        />
      )}
      {welcomeOpen && (
        <FirstWorkoutWelcome
          isToday={firstDay.dia === todayName()}
          onStart={() => { closeWelcome(); startFirst(); }}
          onLater={closeWelcome}
        />
      )}
      <PersonalMessages />
      <MyAppointments onlyPending />
      <FirstSteps onStartWorkout={startFirst} workoutDone={done > 0} hideReminders={pushOffered} />
      {planByTrainer && !planExpired && <p className="trainer-plan-note">{t('📋 Plano montado pelo seu personal')}</p>}
      {planExpired && (
        <div className="plan-expired-banner">
          <span>{planByTrainer
            ? t('⏳ O ciclo do plano do seu personal terminou — fale com ele para o próximo, ou escolha o que treinar agora.')
            : t('⏳ Seu plano venceu e não tem um próximo configurado — escolha o que treinar agora.')}</span>
          <button type="button" className="btn btn--primary btn--sm" onClick={() => setShowPlanEditor(true)}>{t('Escolher plano')}</button>
        </div>
      )}
      {today && !loading && (
        <TodayCard
          day={today} sets={todaySets} done={todayDone}
          onStart={() => { setLiveStart(null); setLiveDay(today.dia); }}
          quickMinutes={quickMinutes}
          onQuick={canQuick ? () => setShowQuick(true) : null}
          mobility={isFlagOn(config.flags, 'mobilidade')}
          travel={travel}
          onTravel={() => {
            setTravel(fullToday.dia, !travel);
            if (!travel) trackFeature('modo_viagem');
            toast(travel ? t('Treino do plano de volta') : t('🧳 Treino de viagem ativado só para hoje'));
            bump();
          }}
          coach={coachEl}
          firstDay={firstDay && firstDay.dia !== today.dia ? firstDay : null}
          onStartFirst={startFirst}
        />
      )}
      {!today && !loading && coach && <div className="today-card">{coachEl}</div>}
      {/* Convite aos lembretes já nos primeiros dias, abaixo do treino de hoje para não empurrá-lo. */}
      {isNewAccount(user) && !welcome && !liveDay && !summary && <PushPrompt card onOffer={setPushOffered} />}
      <WeekProgressCard
        workDays={workDays} done={done} total={total} isDayDone={isDayDone} missedSet={missedSet} volume={volume} load={load} muscles={muscles}
        planStartDate={planStartDate} planEndDate={planEndDate} planExpired={planExpired} planByTrainer={planByTrainer}
      />
      {today && !loading && todayHasSets && !todayDone && (
        <TodayExercises day={today} onOpen={ex => { setLiveStart(today.exercicios.findIndex(e => e.nome === ex.nome)); setLiveDay(today.dia); }} />
      )}
      <NamePrompt />
      {isFlagOn(config.flags, 'checkin_diario') && <DailyCheckin onChange={setCheckin} />}
      <div className="toolbar">
        <p className="toolbar__hint">
          {loading ? t('Carregando dados salvos…') : t('Marque os treinos · salva automático')}
        </p>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn btn--ghost btn--sm" onClick={() => setShowPlanEditor(true)}>{t('⚙️ Editar treino')}</button>
          <button className="btn btn--ghost btn--sm" onClick={handleReset} disabled={loading} aria-label={t('Limpar a semana')}>{t('Limpar')}</button>
        </div>
      </div>
      <div id="treinoContainer">
        <div className={`accordion${loading ? ' accordion--loading' : ''}`} key={`${dataVersion}-${dayEpoch}`}>
          {planDays.map(day => (
            <DayCard
              key={day.dia} day={day} isToday={day.dia === todayName()} bump={bump}
              onRestStart={handleRestStart} onRestAdjust={handleRestAdjust} onFinish={setSummary}
              liveOpen={liveDay === day.dia}
              liveStart={liveDay === day.dia ? liveStart : null}
              onOpenLive={() => { setLiveStart(null); setLiveDay(day.dia); }}
              onCloseLive={() => { setLiveDay(null); setLiveStart(null); }}
            />
          ))}
        </div>
      </div>
      <button type="button" className="btn btn--ghost btn--full" onClick={() => setShowImport(true)}>
        {t('📥 Importar treinos de outro app')}
      </button>
      <footer className="footer">
        <strong>{t('Progressão:')}</strong> {t('suba a carga quando bater o topo das reps')}
        {deload && (deload.active
          ? <> · <strong>{t('Deload')}</strong> {t('esta semana')}</>
          : <> · <strong>{t('Deload')}</strong> {deload.weeksAway === 1 ? t('em 1 semana') : t('em {n} semanas', { n: deload.weeksAway })}</>)}
      </footer>
      {restSession && (
        <RestTimer session={restSession} onClose={() => setRestSession(null)} />
      )}
      {showQuick && fullToday && (
        <QuickWorkoutModal
          day={fullToday} current={quickMinutes}
          onChoose={handleQuickChoice} onClose={() => setShowQuick(false)}
        />
      )}
      {showImport && <ImportWorkoutsModal onImported={refreshPlan} onClose={() => setShowImport(false)} />}
      {showPlanEditor && (
        <PlanEditorModal onClose={() => setShowPlanEditor(false)} />
      )}
      {summary && (
        <WorkoutSummaryModal
          summary={summary}
          onClose={handleSummaryClose}
          onRate={value => saveWorkoutRating(summary.day.dia, value)}
        />
      )}
      {askAppRating && user && (
        <AppRatingModal userId={user.id} onClose={() => setAskAppRating(false)} />
      )}
      {survey && !summary && !askAppRating && !liveDay && (
        <SurveyPrompt survey={survey} onClose={() => setSurvey(null)} />
      )}
    </section>
  );
}
