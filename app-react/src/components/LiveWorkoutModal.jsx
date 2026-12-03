import { useEffect, useRef, useState } from 'react';
import { trackFeature } from '../lib/tracking';
import { createPortal } from 'react-dom';
import { getModalRoot } from '../lib/modalRoot';
import { todayName } from '../data/treinoData';
import { formatDuration } from '../lib/utils';
import { playRestDoneSound } from '../lib/sound';
import { scheduleNativeRestEnd, cancelNativeRestEnd } from '../lib/nativeRest';
import { showWorkoutNotice, clearWorkoutNotice } from '../lib/nativeWorkoutNotice';
import { allSetsDone, countSets, gatherExerciseDetails, setCountOf } from '../lib/workoutSets';
import { useBackToClose } from '../hooks/useBackToClose';
import { useWakeLock } from '../hooks/useWakeLock';
import { useSlideOnChange } from '../hooks/useSlideOnChange';
import { isCardioItem } from '../lib/cardio';
import {
  coachSay, coachStop, coachRestTip, setDoneEvent, setFeedbackEvent, weekEvent, speechTime, speechDetail, speechExercise, FINISH_EVENTS,
} from '../lib/coach';
import { findGroup, groupKindLabel } from '../lib/supersets';
import ExerciseDemo from './ExerciseDemo';
import CoachPrompt from './CoachPrompt';
import HydrationAlert from './HydrationAlert';
import OfflineBanner from './OfflineBanner';
import { isIntensity, intensityLabel, intensityHint } from '../lib/intensity';

import { t, tEx, tTec, tFoco, tReps, nSeries } from '../lib/i18n';
function isExerciseDone(ex, dia) {
  const n = setCountOf(ex);
  return n > 0 && allSetsDone(ex, n, dia);
}

// Tempo sem marcar série (fora do descanso) até o treinador chamar de volta.
const IDLE_NUDGE_MS = 3 * 60 * 1000;

// Modo treino ao vivo: um exercício por vez em tela cheia, com o descanso
// embutido (sem modal bloqueando a próxima série) e a tela sempre acesa.
// Os blocos de exercício vêm prontos do DayCard (renderExercise) — o mesmo
// ExerciseBlock/SetRow da lista, então salvar, sugestões e recordes funcionam
// igual nos dois modos. Re-renderiza a cada bump() da TreinoPage e a cada
// tique do cronômetro do DayCard.
// week: { done, total } treinos da semana, para o treinador comentar na abertura.
// drinkAlert/onDrink/onDismissDrink: lembrete de água, disparado pelo DayCard
// (hooks/useWorkoutHydration) — aqui só aparece no lugar certo da tela.
export default function LiveWorkoutModal({ day, timer, week, renderExercise, onFinish, onClose, drinkAlert = null, onDrink, onDismissDrink, startIndex = null }) {
  useBackToClose(onClose);
  useWakeLock();
  const items = [...day.exercicios, ...day.pos];
  const [index, setIndex] = useState(() => {
    // Aberto pela lista "Exercícios de hoje": começa no exercício tocado.
    if (Number.isInteger(startIndex) && startIndex >= 0 && startIndex < items.length) return startIndex;
    const firstPending = items.findIndex(ex => setCountOf(ex) > 0 && !isExerciseDone(ex, day.dia));
    return firstPending === -1 ? 0 : firstPending;
  });
  const [rest, setRest] = useState(null); // { id, label, total, endsAt }
  const [now, setNow] = useState(() => Date.now());
  const [fullName, setFullName] = useState(null); // exercício com o nome aberto
  const restSeq = useRef(0);
  const indexRef = useRef(index);
  indexRef.current = index;
  const bodyRef = useRef(null);

  useEffect(() => {
    // live-open: sobe o toast pro topo, longe do descanso e do rodapé (live.css)
    trackFeature('live_mode');
    document.body.classList.add('modal-open', 'live-open');
    return () => document.body.classList.remove('modal-open', 'live-open');
  }, []);

  useEffect(() => {
    bodyRef.current?.scrollTo({ top: 0 });
  }, [index]);
  useSlideOnChange(bodyRef, index);

  // Treinador por voz (opcional, ver lib/coach.js): abertura do treino e a
  // apresentação de cada exercício. O primeiro entra na fila depois da abertura.
  // Também é o que a voz diz ao ser ligada pelo convite (CoachPrompt).
  const coachOpened = useRef(false);
  // Troca automática dentro de um bi-set: a voz só diz o nome, sem repetir
  // séries e reps a cada volta.
  const groupHop = useRef(false);
  function announce(first) {
    if (first) {
      // Não chamar de "hoje" um treino de outro dia, nem convidar a treinar de novo
      // um treino que já foi concluído.
      const concluido = timer.status === 'finished' || localStorage.getItem(`treino_${day.dia}`) === 'true';
      const abertura = concluido ? 'review' : day.dia === todayName() ? 'start' : 'startOther';
      coachSay(abertura, { foco: speechExercise(day.foco), dia: day.dia });
      const semana = !concluido && week && weekEvent(week);
      if (semana) coachSay(semana, {}, { queue: true });
    }
    const item = items[index];
    if (groupHop.current) {
      groupHop.current = false;
      coachSay('superset', { exercicio: speechExercise(item.nome) });
      return;
    }
    coachSay('exercise', { exercicio: speechExercise(item.nome), detalhe: speechDetail(item) }, { queue: first });
  }
  useEffect(() => {
    const first = !coachOpened.current;
    coachOpened.current = true;
    announce(first);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index]);

  useEffect(() => () => coachStop({ keep: FINISH_EVENTS }), []);

  // Conta o descanso pelo horário de término (não por decremento a cada
  // segundo): com a tela bloqueada ou o app em segundo plano o setInterval
  // atrasa, mas o tempo restante continua certo ao voltar.
  useEffect(() => {
    if (!rest) return;
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, [rest]);

  const restLeft = rest ? Math.max(0, Math.ceil((rest.endsAt - now) / 1000)) : 0;
  const restDone = !!rest && restLeft === 0;

  useEffect(() => {
    if (rest && restLeft === 10 && rest.total > 10) coachSay('rest10');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [restLeft, rest?.id]);

  useEffect(() => {
    if (!restDone) return;
    playRestDoneSound();
    coachSay('restDone', {}, { delayMs: 3900 }); // depois do alarme, sem sobrepor
    const id = setTimeout(endRest, 1500);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [restDone, rest?.id]);

  // Aviso do sistema (app Android) para o fim do descanso com a tela apagada;
  // reagendado quando o tempo muda (+15s) e cancelado ao pular ou fechar.
  const restEndsAt = rest?.endsAt;
  useEffect(() => {
    if (!restEndsAt) return undefined;
    scheduleNativeRestEnd((restEndsAt - Date.now()) / 1000, rest.label);
    return () => { cancelNativeRestEnd(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [restEndsAt]);

  // Fim do descanso (acabou o tempo ou a pessoa tocou em "Pular"). Se fechou
  // todas as séries do exercício, segue sozinho pro próximo. Só se a pessoa
  // ainda está nele (bi-set já troca por conta própria) e se não é o último
  // (aí fica o "Finalizar treino").
  function endRest() {
    const from = rest?.index;
    setRest(null);
    if (from != null && indexRef.current === from && from < items.length - 1 && isExerciseDone(items[from], day.dia)) {
      setIndex(from + 1);
    }
  }

  function handleRestStart(label, seconds, nextName) {
    // Depois da última série do treino não há o que esperar: sem contagem de
    // descanso (antes corria 60s na frente do "Finalizar treino"), só o anúncio.
    if (announceSetDone(seconds, nextName) === 'allDone') { setRest(null); return; }
    restSeq.current += 1;
    const start = Date.now();
    setNow(start);
    setRest({ id: restSeq.current, label, total: seconds, endsAt: start + seconds * 1000, index });
  }

  // A série acabou de ser marcada (o localStorage já tem o check): em vez de só
  // contar o descanso, o treinador comenta em que pé o treino está.
  // Série marcada num bi-set/circuito (step de nextInGroup): ainda falta alguém
  // na volta → vai direto pra ele; fechou a volta → descanso do grupo e já
  // mostra o primeiro da próxima volta.
  function handleGroupStep(doneEx, step) {
    if (step.rest && step.seconds > 0) handleRestStart(doneEx.nome, step.seconds, step.next);
    const to = step.next ? items.findIndex(i => i.nome === step.next) : -1;
    if (to === -1 || to === index) return;
    groupHop.current = !step.rest;
    setTimeout(() => setIndex(to), 450);
  }

  function announceSetDone(seconds, nextName) {
    const details = gatherExerciseDetails(day);
    const { done, total } = countSets(details);
    const sets = details.find(d => d.nome === ex.nome)?.sets || [];
    const event = setDoneEvent({
      leftInExercise: sets.filter(s => !s.done).length,
      leftInWorkout: total - done,
      crossedHalf: !halfSaid.current && done * 2 >= total,
    });
    if (event === 'halfway') halfSaid.current = true;
    // Num descanso comum, o treinador comenta a série anotada quando ela fugiu
    // da meta — cada comentário uma vez por exercício, para não virar sermão.
    // Os marcos (fim do exercício, metade, fim do treino) têm prioridade.
    const justDone = [...sets].reverse().find(s => s.done);
    const feedback = (event === 'rest' || event === 'lastSet') && justDone && setFeedbackEvent(ex.reps, sets, justDone.n);
    const feedbackKey = feedback && `${ex.nome}:${feedback}`;
    if (feedback && !feedbackSaid.current.has(feedbackKey)) {
      feedbackSaid.current.add(feedbackKey);
      coachSay(feedback, { tempo: speechTime(seconds), reps: parseInt(justDone.reps, 10) });
      return event;
    }
    coachSay(event, {
      tempo: speechTime(seconds),
      ...(event === 'exerciseDone' && (nextName || next) && { proximo: speechExercise(nextName || next.nome) }),
    });
    if (event === 'rest' || event === 'lastSet') {
      const tip = coachRestTip({ tecnica: ex.tecnica, seconds, techniqueSaid: techniqueSaid.current.has(ex.nome) });
      if (tip === 'technique') techniqueSaid.current.add(ex.nome);
    }
    return event;
  }

  function addRest(seconds) {
    setRest(r => r && { ...r, total: r.total + seconds, endsAt: r.endsAt + seconds * 1000 });
  }

  const ex = items[index];
  const isLast = index === items.length - 1;
  const exDone = isExerciseDone(ex, day.dia);
  const { done: setsDone, total: setsTotal } = countSets(gatherExerciseDetails(day));
  // Funil do treino (painel → Novidades): abriu o modo treino, marcou a primeira
  // série, e saiu com ou sem ter marcado alguma. Mostra onde quem começa desiste.
  const setsDoneRef = useRef(setsDone);
  setsDoneRef.current = setsDone;
  const setsAtOpen = useRef(setsDone);
  useEffect(() => {
    trackFeature('live_open');
    // De propósito lê o valor mais recente no cleanup (a ref guarda as séries
    // marcadas até a saída): é um contador, não um nó do DOM.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    return () => trackFeature(setsDoneRef.current > setsAtOpen.current ? 'live_exit_with_sets' : 'live_exit_no_sets');
  }, []);
  useEffect(() => {
    if (setsDone > setsAtOpen.current) trackFeature('live_first_set');
  }, [setsDone]);
  // Quem reabre o treino já além da metade não ouve "metade do treino" de novo.
  const halfSaid = useRef(setsDone * 2 >= setsTotal);
  const techniqueSaid = useRef(new Set());
  const feedbackSaid = useRef(new Set());

  // Modo "à vontade": avisa a pausa e a retomada do cronômetro.
  const prevStatus = useRef(timer.status);
  useEffect(() => {
    if (prevStatus.current === 'running' && timer.status === 'paused') coachSay('paused');
    if (prevStatus.current === 'paused' && timer.status === 'running') coachSay('resumed');
    prevStatus.current = timer.status;
  }, [timer.status]);

  // Modo "à vontade": se o treino fica parado num exercício de séries (fora do
  // descanso), o treinador chama de volta — uma vez só, até algo acontecer.
  const lastActivity = useRef(Date.now());
  const nudged = useRef(false);
  useEffect(() => {
    lastActivity.current = Date.now();
    nudged.current = false;
  }, [index, setsDone, rest?.id, timer.status]);
  const canIdle = timer.status === 'running' && !rest && !exDone && setCountOf(ex) > 0 && !isCardioItem(ex);
  useEffect(() => {
    if (!canIdle) return;
    const id = setInterval(() => {
      if (nudged.current || Date.now() - lastActivity.current < IDLE_NUDGE_MS) return;
      nudged.current = true;
      coachSay('idle', { exercicio: speechExercise(ex.nome) });
    }, 15000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canIdle, index]);

  const pct = setsTotal ? (setsDone / setsTotal) * 100 : 0;
  const finished = timer.status === 'finished';

  // Notificação fixa no app Android: exercício e série atuais, ou o fim do descanso.
  const noticeBody = rest && !restDone
    ? t('Descanso até {hora} · {exercicio}', { hora: new Date(rest.endsAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }), exercicio: tEx(ex.nome) })
    : t('{exercicio} · {feitas}/{total} séries', { exercicio: tEx(ex.nome), feitas: setsDone, total: setsTotal });
  useEffect(() => {
    if (finished) { clearWorkoutNotice(); return; }
    showWorkoutNotice(t('Treino de {dia} em andamento', { dia: t(day.dia) }), noticeBody);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [noticeBody, finished]);
  useEffect(() => () => { clearWorkoutNotice(); }, []);
  const isPos = index >= day.exercicios.length;
  const next = items[index + 1];
  const restPct = rest ? Math.min(100, ((rest.total - restLeft) / rest.total) * 100) : 0;
  const group = isPos ? null : findGroup(day.exercicios, ex.nome);
  const groupPos = group ? group.members.findIndex(m => m.nome === ex.nome) : -1;

  return createPortal(
    <div className="live" role="dialog" aria-modal="true" aria-label={t('Modo treino — {dia}', { dia: t(day.dia) })}>
      <header className="live__top">
        <button type="button" className="live__icon-btn" aria-label={t('Sair do modo treino')} onClick={onClose}>✕</button>
        <div className="live__heading">
          <span className="live__day">{t(day.dia)}</span>
          <span className="live__focus">{tFoco(day.foco)}</span>
        </div>
        <div className="live__top-right">
          <div className={`live__clock${timer.status === 'paused' ? ' live__clock--paused' : ''}`} aria-label={t('Tempo de treino')}>
            {formatDuration(timer.elapsedMs)}
          </div>
          {!isLast && (
            <button type="button" className="link-btn" onClick={onFinish}>{finished ? t('Resumo') : t('Finalizar')}</button>
          )}
        </div>
      </header>

      <OfflineBanner />

      <div className="live__progress" aria-label={t('{setsDone} de {setsTotal} séries concluídas', { setsDone, setsTotal })}>
        <div className="live__progress-fill" style={{ width: `${pct}%` }} />
      </div>

      {/* Com um exercício só não há para onde navegar, e o segmento único cheio
          parecia uma segunda barra de progresso (em 100%) logo abaixo da de séries. */}
      {items.length > 1 && (
      <div className="live__steps" role="tablist" aria-label={t('Exercícios do treino')}>
        {items.map((item, i) => (
          <button
            key={item.nome} type="button" role="tab"
            aria-selected={i === index} aria-label={tEx(item.nome)}
            className={[
              'live__step',
              i === index && 'live__step--current',
              isExerciseDone(item, day.dia) && 'live__step--done',
              i >= day.exercicios.length && 'live__step--pos',
              i < day.exercicios.length && findGroup(day.exercicios, item.nome) && 'live__step--grouped',
            ].filter(Boolean).join(' ')}
            onClick={() => setIndex(i)}
          />
        ))}
      </div>
      )}

      <main className="live__body" ref={bodyRef}>
        <div className="live__ex-head">
          <span className="live__kicker">
            {t('{v1} {v2}{setsDone}/{setsTotal} séries no total', { v1: isPos ? t('Pós-treino') : t('Exercício {n} de {total}', { n: index + 1, total: day.exercicios.length }), v2: ' · ', setsDone, setsTotal })}
          </span>
          {group && (
            <span className="live__group">
              🔗 {groupKindLabel(group.members.length)} {group.letter} · {groupPos + 1}/{group.members.length}
              {group.members[groupPos + 1] && <> · {t('depois:')} {tEx(group.members[groupPos + 1].nome)}</>}
            </span>
          )}
          {!isPos && day.foco && <span className="live__tag">{tFoco(day.foco)}</span>}
          {/* nome longo corta em 3 linhas: um toque mostra inteiro */}
          <h2 className={fullName === index ? 'live__ex-name live__ex-name--full' : 'live__ex-name'} title={tEx(ex.nome)} onClick={() => setFullName(v => (v === index ? null : index))}>{tEx(ex.nome)}</h2>
          <div className="live__chips">
            {setCountOf(ex) > 0 && !isCardioItem(ex) && <span className="live__chip">{nSeries(ex.series)}</span>}
            <span className="live__chip">{tReps(ex.reps)}{setCountOf(ex) > 0 && !isCardioItem(ex) ? ' reps' : ''}</span>
            {ex.descanso && ex.descanso !== '-' && <span className="live__chip">⏱ {ex.descanso}</span>}
            <ExerciseDemo nome={ex.nome} tecnica={ex.tecnica} variant="chip" />
          </div>
          {isIntensity(ex.intensidade) && <p className="live__tecnica">⚡ {intensityLabel(ex.intensidade)} — {intensityHint(ex.intensidade)}</p>}
          {ex.tecnica && <p className="live__tecnica">💡 {tTec(ex.tecnica)}</p>}
        </div>

        {setCountOf(ex) > 0 ? (
          <div className="live__block">{renderExercise(ex, handleRestStart, handleGroupStep, addRest)}</div>
        ) : (
          <div className="empty-state empty-state--inline">
            <p className="empty-state__text">{t('Sem séries pra registrar aqui — faça o combinado e siga pro próximo.')}</p>
          </div>
        )}

        {exDone && (
          <div className="live__done-note" role="status">
            {t('✅ Exercício concluído')}{next ? <> {t('· próximo:')} <strong>{tEx(next.nome)}</strong></> : ''}
          </div>
        )}
        {/* Convite da voz só depois da primeira série, no fim da tela: no começo ele
            empurrava o exercício para baixo, e no topo apareceria por cima das séries
            logo depois do ✓. Ele chega no descanso, quando a pessoa tem tempo de ler. */}
        {setsDone > 0 && <CoachPrompt onEnabled={() => announce(true)} />}
      </main>

      {rest && (
        <div className={`live__rest${restDone ? ' live__rest--done' : ''}`} role="timer" aria-live="polite">
          <div className="live__rest-bar" style={{ width: `${restPct}%` }} />
          <div className="live__rest-row">
            <div className="live__rest-info">
              <span className="live__rest-label">{restDone ? t('Descanso concluído') : t('Descanso')}</span>
              <span className="live__rest-time">
                {restDone ? t('Bora! 💪') : `${String(Math.floor(restLeft / 60)).padStart(2, '0')}:${String(restLeft % 60).padStart(2, '0')}`}
              </span>
            </div>
            {!restDone && (
              <div className="live__rest-actions">
                <button type="button" className="btn btn--ghost btn--sm" aria-label={t('Mais 15 segundos de descanso')} onClick={() => addRest(15)}>+15s</button>
                <button type="button" className="btn btn--outline btn--sm" onClick={endRest}>{t('Pular')}</button>
              </div>
            )}
          </div>
        </div>
      )}

      {drinkAlert && <HydrationAlert onDrink={onDrink} onDismiss={onDismissDrink} />}

      {timer.status === 'paused' && (
        <div className="live__paused" role="status">
          <span>{t('⏸ Treino pausado')}</span>
          <button type="button" className="btn btn--primary btn--sm" onClick={timer.resume}>{t('▶ Continuar')}</button>
        </div>
      )}

      <footer className="live__footer">
        <button
          type="button" className="live__nav-btn" aria-label={t('Exercício anterior')}
          disabled={index === 0} onClick={() => setIndex(i => i - 1)}
        >‹</button>
        {!finished && (
          <button
            type="button" className="live__nav-btn"
            aria-label={timer.status === 'paused' ? t('Continuar treino') : t('Pausar treino')}
            onClick={timer.status === 'paused' ? timer.resume : timer.pause}
          >{timer.status === 'paused' ? '▶' : '⏸'}</button>
        )}
        {isLast ? (
          <button type="button" className="btn btn--primary live__next" onClick={onFinish}>
            {finished ? t('📋 Ver resumo') : t('🏁 Finalizar treino')}
          </button>
        ) : (
          <button
            type="button"
            className="btn btn--primary live__next"
            onClick={() => setIndex(i => i + 1)}
          >
            {t('Próximo')} <span aria-hidden="true">›</span>
          </button>
        )}
      </footer>
    </div>,
    getModalRoot()
  );
}
