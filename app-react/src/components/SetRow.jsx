import { useEffect, useRef, useState } from 'react';
import { hapticTap } from '../lib/nativeHaptics';
import { useAuth } from '../context/useAuth';
import { useWorkout } from '../context/useWorkout';
import { useToast } from '../context/useToast';
import { parseRestSeconds } from '../lib/utils';
import { checkForNewPR, invalidateExerciseHistory } from '../lib/records';
import { adaptRest, restDelta, claimRest, ownsRest } from '../lib/restAdapt';
import { coachSay, noteRecord, speechExercise, speechLoad } from '../lib/coach';
import { isNotifyEnabled } from '../lib/notifications';
import { postActivity } from '../lib/friends';
import { sendPushToSelf } from '../lib/pushSubscriptions';
import { weightUnit } from '../lib/trainingPrefs';
import { toInputText, toKgText, unitToKg } from '../lib/units';

import { t, tEx, decimal } from '../lib/i18n';
import { INTENSITY_KEYS, normalizeIntensity, intensityLabel } from '../lib/intensity';
// onSetDone: só nos exercícios de bi-set/circuito — quem decide o descanso e o
// próximo exercício é o grupo (WorkoutDayCard), não o descanso desta série.
//
// version: muda quando alguém de fora grava nesta série (repetir a Série 1 nas
// outras, "Marcar todas", sugestão aplicada, voltar do modo ao vivo). A linha
// relê os valores em vez de ser recriada: recriar no meio de um toque perdia o
// ✓ — ao digitar as reps da Série 1 e tocar no ✓ direto, o blur do campo
// repetia os valores nas outras séries, a linha era trocada entre o soltar do
// campo e o clique, e a série não era marcada.
// bodyweight: exercício de peso corporal (lib/bodyweight.js) — a carga é a extra (+) ou a ajuda da máquina (−), e pode ficar vazia.
export default function SetRow({ ex, n, day, bump, onRestStart, onSetDone, onFillOthers, onRestAdjust, started, version, bodyweight = false }) {
  const { user } = useAuth();
  const { saveSetState, workoutIds } = useWorkout();
  const toast = useToast();
  // Unidade de carga da conta: o aparelho e o banco guardam kg; o campo mostra e recebe a unidade escolhida.
  const unit = weightUnit(user);
  const stored = field => localStorage.getItem(`set_${day.dia}_${ex.nome}_${n}_${field}`);
  const [carga, setCarga] = useState(() => toInputText(stored('carga') || '', unit));
  const [reps, setReps] = useState(() => stored('reps') || '');
  const [done, setDone] = useState(() => stored('done') === 'true');
  const [saved, setSaved] = useState(false);
  // RIR opcional: '' = não respondeu. A pergunta só aparece com a série feita.
  const [rir, setRir] = useState(() => stored('rir') || '');
  // Tipo da série ('' = normal). Sem escolha própria, vale a técnica prescrita
  // no exercício, gravada ao marcar a série como feita.
  const prescribed = normalizeIntensity(ex.intensidade) || '';
  const [tipo, setTipo] = useState(() => stored('tipo') ?? '');

  // Descanso que este ✓ iniciou: base do plano e o RIR que já está embutido nele
  // (o da série anterior, até a pessoa anotar o desta).
  const restRef = useRef(null);
  const restKey = `${day.dia}|${ex.nome}|${n}`;

  const seenVersion = useRef(version);
  useEffect(() => {
    if (seenVersion.current === version) return;
    seenVersion.current = version;
    setCarga(toInputText(stored('carga') || '', unit));
    setReps(stored('reps') || '');
    setDone(stored('done') === 'true');
    setRir(stored('rir') || '');
    setTipo(stored('tipo') ?? '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version]);
  const tipoShown = tipo || prescribed;
  const cargaSaveTimer = useRef(null);
  const repsSaveTimer = useRef(null);

  async function flushCarga(val, showFlash) {
    if (!user) return;
    await saveSetState(day.dia, ex.nome, n, { carga: val === '' ? null : (unit === 'lb' ? unitToKg(val, unit) : parseFloat(val)) });
    if (showFlash) {
      setSaved(true);
      setTimeout(() => setSaved(false), 1200);
    }
  }

  async function flushReps(val, showFlash) {
    if (!user) return;
    await saveSetState(day.dia, ex.nome, n, { reps: val === '' ? null : parseFloat(val) });
    if (showFlash) {
      setSaved(true);
      setTimeout(() => setSaved(false), 1200);
    }
  }

  function handleCargaInput(e) {
    const val = e.target.value;
    setCarga(val);
    localStorage.setItem(`set_${day.dia}_${ex.nome}_${n}_carga`, toKgText(val, unit));
    bump();
    clearTimeout(cargaSaveTimer.current);
    // Salva em background a cada pausa de digitação, mas sem piscar — o flash
    // visual só acontece quando o usuário termina o campo (blur), pra não
    // piscar várias vezes numa digitação com pausas.
    cargaSaveTimer.current = setTimeout(() => flushCarga(val, false), 800);
  }

  function handleRepsInput(e) {
    const val = e.target.value;
    setReps(val);
    localStorage.setItem(`set_${day.dia}_${ex.nome}_${n}_reps`, val);
    bump();
    clearTimeout(repsSaveTimer.current);
    repsSaveTimer.current = setTimeout(() => flushReps(val, false), 800);
  }

  // Assim que carga e reps da Série 1 estão preenchidos, propaga pras demais
  // séries do exercício que ainda estiverem vazias — poupa redigitar o mesmo
  // peso/reps em cada série. Só dispara pra n===1 (a primeira que o usuário
  // preenche no fluxo normal) e só nas que estão vazias, pra não sobrescrever
  // uma série que o usuário já tenha ajustado de propósito (drop-set, pirâmide).
  function maybeFillOthers(nextCarga, nextReps) {
    if (n !== 1 || !onFillOthers || nextCarga === '' || nextReps === '') return;
    onFillOthers(toKgText(nextCarga, unit), nextReps);
  }

  // Ao sair do campo (blur), salva na hora — sem isso, um F5 rápido logo após
  // digitar pode acontecer antes do debounce de 800ms disparar, perdendo o valor.
  function handleCargaBlur() {
    clearTimeout(cargaSaveTimer.current);
    flushCarga(carga, true);
    maybeFillOthers(carga, reps);
  }

  function handleRepsBlur() {
    clearTimeout(repsSaveTimer.current);
    flushReps(reps, true);
    maybeFillOthers(carga, reps);
  }

  // Reload/fechar de aba destrói os setTimeout pendentes antes deles rodarem —
  // dispara os saves na hora (o fetch com keepalive do client sobrevive ao unload).
  useEffect(() => {
    function flushPending() {
      if (cargaSaveTimer.current) {
        clearTimeout(cargaSaveTimer.current);
        flushCarga(carga, false);
      }
      if (repsSaveTimer.current) {
        clearTimeout(repsSaveTimer.current);
        flushReps(reps, false);
      }
    }
    window.addEventListener('pagehide', flushPending);
    window.addEventListener('beforeunload', flushPending);
    return () => {
      window.removeEventListener('pagehide', flushPending);
      window.removeEventListener('beforeunload', flushPending);
    };
  });

  // Tocar no valor já escolhido limpa a resposta.
  function handleRir(value) {
    const next = rir === String(value) ? '' : String(value);
    setRir(next);
    localStorage.setItem(`set_${day.dia}_${ex.nome}_${n}_rir`, next);
    bump();
    if (user) saveSetState(day.dia, ex.nome, n, { rir: next === '' ? null : Number(next) });
    // Série acabou de acabar: o descanso em andamento passa a refletir o esforço desta série.
    const r = restRef.current;
    // Só enquanto o descanso corre: depois de acabar (ou de outra série tomar o lugar) não mexe.
    if (r && onRestAdjust && ownsRest(restKey) && Date.now() < r.endsAt) {
      const delta = restDelta(r.base, r.rir, next);
      r.rir = next;
      r.endsAt += delta * 1000;
      if (delta) onRestAdjust(delta);
    }
  }

  function handleTipo(value) {
    setTipo(value);
    localStorage.setItem(`set_${day.dia}_${ex.nome}_${n}_tipo`, value);
    bump();
    if (user) saveSetState(day.dia, ex.nome, n, { tipo: value || null });
  }

  async function handleCheck() {
    const next = !done;
    setDone(next);
    if (next) hapticTap();
    localStorage.setItem(`set_${day.dia}_${ex.nome}_${n}_done`, next);
    bump();
    if (next) {
      // Descanso adaptado ao esforço da série anterior (RIR 0: mais; 3+: menos).
      const prevRir = n > 1 ? localStorage.getItem(`set_${day.dia}_${ex.nome}_${n - 1}_rir`) : null;
      const restSeconds = adaptRest(parseRestSeconds(ex.descanso), prevRir);
      invalidateExerciseHistory();
      if (onSetDone) onSetDone(n);
      else if (restSeconds > 0) {
        restRef.current = { base: parseRestSeconds(ex.descanso), rir: prevRir, endsAt: Date.now() + restSeconds * 1000 };
        claimRest(restKey);
        onRestStart(ex.nome, restSeconds);
      }
    }
    if (user) {
      const wId = await saveSetState(day.dia, ex.nome, n, { completed: next, ...(next && tipoShown && { tipo: tipoShown }) });
      if (next) {
        const cargaNum = unit === 'lb' ? unitToKg(carga, unit) : parseFloat(carga);
        if (Number.isFinite(cargaNum)) {
          try {
            const pr = await checkForNewPR(user.id, ex.nome, cargaNum, reps, {
              workoutId: wId ?? workoutIds[day.dia], setNumber: n,
            });
            if (pr) {
              toast(t('🏆 Novo recorde em {nome}!', { nome: tEx(ex.nome) }));
              coachSay('pr', { exercicio: speechExercise(ex.nome), carga: speechLoad(cargaNum) }, { queue: true });
              noteRecord(day.dia, ex.nome);
              postActivity('recorde', t('Novo recorde em {nome}', { nome: ex.nome }), `${decimal(cargaNum)}kg`);
              if (isNotifyEnabled(user.user_metadata, 'notifyRecords')) {
                sendPushToSelf({
                  title: t('🏆 Novo recorde!'),
                  body: `${tEx(ex.nome)}: ${decimal(cargaNum)}kg`,
                  tag: `pr-${ex.nome}`,
                }).catch(err => console.error('sendPushToSelf:', err));
              }
            }
          } catch (err) {
            console.error('checkForNewPR:', err);
          }
        }
      }
    }
  }

  return (
    <div className="set-row-wrap">
      <div className="set-row">
        <span className="set-row__label">{t('Série {n}', { n })}</span>
        <span className="set-row__field">
          <input
            className={`set-row__carga${saved ? ' saved' : ''}`}
            type="text" inputMode={bodyweight ? 'text' : 'decimal'} placeholder={bodyweight ? `+${unit}` : unit} autoComplete="off"
            aria-label={bodyweight ? t('Carga extra (use - para máquina assistida), {nome}, série {n}', { nome: tEx(ex.nome), n }) : t('Carga em kg, {nome}, série {n}', { nome: tEx(ex.nome), n })}
            value={carga} onChange={handleCargaInput} onBlur={handleCargaBlur}
            disabled={!started} title={started ? undefined : t('Inicie o treino para registrar as séries')}
          />
          <span className="set-row__unit" aria-hidden="true">{unit}</span>
        </span>
        <span className="set-row__field">
          <input
            className={`set-row__carga${saved ? ' saved' : ''}`}
            type="text" inputMode="numeric" placeholder="reps" autoComplete="off"
            aria-label={t('Repetições, {nome}, série {n}', { nome: tEx(ex.nome), n })}
            value={reps} onChange={handleRepsInput} onBlur={handleRepsBlur}
            disabled={!started} title={started ? undefined : t('Inicie o treino para registrar as séries')}
          />
          <span className="set-row__unit" aria-hidden="true">reps</span>
        </span>
        <button
          type="button"
          className={`set-row__check${done ? ' set-row__check--done' : ''}`}
          aria-pressed={done}
          onClick={handleCheck}
          disabled={!started} title={started ? t('Marcar a série {n} de {nome} como feita', { n, nome: tEx(ex.nome) }) : t('Inicie o treino para registrar as séries')}
        >✓</button>
      </div>
      {done && (
        <div className="set-row__rir" role="group" aria-label={t('Quantas reps ainda sobravam?')}>
          <span className="set-row__rir-label">{t('Sobraram?')}</span>
          {[0, 1, 2, 3, 4].map(v => (
            <button
              key={v} type="button"
              className={`set-row__rir-btn${rir === String(v) ? ' set-row__rir-btn--on' : ''}`}
              aria-pressed={rir === String(v)}
              title={v === 0 ? t('Foi até a falha') : t('{n} reps sobrando', { n: v === 4 ? '4+' : v })}
              onClick={() => handleRir(v)}
            >{v === 4 ? '4+' : v}</button>
          ))}
          <select
            className="set-row__tipo" value={tipoShown} onChange={e => handleTipo(e.target.value)}
            aria-label={t('Tipo da série')}
          >
            <option value="">{t('Normal')}</option>
            {INTENSITY_KEYS.map(k => <option key={k} value={k}>{intensityLabel(k)}</option>)}
          </select>
        </div>
      )}
    </div>
  );
}
