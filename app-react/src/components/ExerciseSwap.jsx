import { useState } from 'react';
import { fetchSwapContext, pickAlternatives } from '../lib/exerciseSwap';
import { substituteExercise } from '../lib/workoutPlans';
import { logExerciseSwap } from '../lib/tracking';
import { exerciseFitsLimits, exerciseNeedsBar } from '../data/planPersonalization';
import { computeImcBracket } from '../data/workoutAdjustments';
import { saveDaySwap, clearDaySwap } from '../lib/daySwap';
import { isFlagOn } from '../lib/appConfig';
import { useAppConfig } from '../context/useAppConfig';

import { t, tEx } from '../lib/i18n';
// "Trocar exercício": lista alternativas da biblioteca (mesmo grupo muscular e
// tipo, no nível do usuário, fora do dia e sem o que já machucou) e troca no
// plano. A prescrição (séries/reps/descanso) do dia é mantida; o histórico de
// carga de cada exercício continua separado (ver substituteExercise).
// Duas escolhas: "Só hoje" (lib/daySwap.js: o plano não muda) e "No plano".
// onSwappedToday: a página relê o dia depois de uma troca só de hoje.
export default function ExerciseSwap({ ex, day, user, toast, onSwapped, onSwappedToday }) {
  const { config } = useAppConfig();
  const todayOn = !!onSwappedToday && isFlagOn(config.flags, 'trocar_hoje');
  const [open, setOpen] = useState(false);
  const [scope, setScope] = useState(todayOn ? 'hoje' : 'plano');
  const [state, setState] = useState({ loading: false, known: true, options: [], error: '' });
  const [swapping, setSwapping] = useState('');

  async function handleToggle() {
    if (open) { setOpen(false); return; }
    setOpen(true);
    setState({ loading: true, known: true, options: [], error: '' });
    try {
      const { library, avoidNames } = await fetchSwapContext(user.id);
      const md = user.user_metadata || {};
      const limits = { nivel: md.nivel, bracket: computeImcBracket(md.peso, md.altura) };
      const semBarra = md.local === 'casa' && !md.temBarra;
      const { known, options } = pickAlternatives({
        current: ex, nivel: md.nivel, local: md.local,
        library: library.filter(r => exerciseFitsLimits(r.nome, md.limitacoes, md.idade, limits)
          && !(semBarra && exerciseNeedsBar(r.nome))),
        dayNames: [...day.exercicios, ...day.pos].map(e => e.nome), avoidNames,
      });
      setState({ loading: false, known, options, error: '' });
    } catch (err) {
      console.error('fetchSwapContext:', err);
      setState({ loading: false, known: true, options: [], error: t('Não foi possível carregar as alternativas.') });
    }
  }

  function handlePickToday(option) {
    saveDaySwap(day.dia, ex.swappedFrom || ex.nome, option);
    logExerciseSwap(ex.nome, option.nome, 'hoje');
    toast(t('🔄 Trocado só hoje por {nome}', { nome: tEx(option.nome) }));
    setOpen(false);
    onSwappedToday();
  }

  function handleUndoToday() {
    clearDaySwap(day.dia, ex.swappedFrom);
    toast(t('↩︎ Voltar para {nome}', { nome: tEx(ex.swappedFrom) }));
    setOpen(false);
    onSwappedToday();
  }

  async function handlePick(option) {
    if (swapping) return;
    if (todayOn && scope === 'hoje') { handlePickToday(option); return; }
    setSwapping(option.nome);
    try {
      await substituteExercise(ex.id, {
        nome: option.nome, series: ex.series, reps: ex.reps, descanso: ex.descanso, tecnica: option.tecnica || '',
      });
      logExerciseSwap(ex.nome, option.nome, 'escolha');
      toast(t('🔄 Trocado por {nome}', { nome: tEx(option.nome) }));
      setOpen(false);
      await onSwapped();
    } catch (err) {
      console.error('substituteExercise:', err);
      toast(t('⚠️ Erro ao trocar o exercício'));
    } finally {
      setSwapping('');
    }
  }

  return (
    <div className="ex-swap">
      <button type="button" className="ex-swap__toggle" aria-expanded={open} onClick={handleToggle}>
        {t('🔄 Trocar exercício')}
      </button>
      {open && (
        <div className="ex-swap__panel">
          {todayOn && ex.swappedFrom && (
            <button type="button" className="ex-swap__option" onClick={handleUndoToday}>
              <span className="ex-swap__name">{t('↩︎ Voltar para {nome}', { nome: tEx(ex.swappedFrom) })}</span>
            </button>
          )}
          {todayOn && (
            <div className="ex-swap__scope" role="radiogroup" aria-label={t('Quando vale a troca')}>
              <button type="button" role="radio" aria-checked={scope === 'hoje'} className={`ex-swap__scope-btn${scope === 'hoje' ? ' ex-swap__scope-btn--on' : ''}`} onClick={() => setScope('hoje')}>{t('📅 Só hoje')}</button>
              <button type="button" role="radio" aria-checked={scope === 'plano'} className={`ex-swap__scope-btn${scope === 'plano' ? ' ex-swap__scope-btn--on' : ''}`} onClick={() => setScope('plano')}>{t('📌 No plano')}</button>
            </div>
          )}
          {state.loading && <p className="ex-swap__hint">{t('Buscando alternativas…')}</p>}
          {state.error && <p className="ex-swap__hint">{state.error}</p>}
          {!state.loading && !state.error && !state.known && (
            <p className="ex-swap__hint">{t('Este exercício é personalizado, então não há alternativas automáticas. Edite-o no editor do seu plano.')}</p>
          )}
          {!state.loading && !state.error && state.known && state.options.length === 0 && (
            <p className="ex-swap__hint">{t('Sem alternativas para o seu nível agora.')}</p>
          )}
          {state.options.map(o => (
            <button
              key={o.nome} type="button" className="ex-swap__option"
              disabled={!!swapping} onClick={() => handlePick(o)}
            >
              <span className="ex-swap__name">{swapping === o.nome ? t('Trocando…') : tEx(o.nome)}</span>
              {o.equipamento && <span className="ex-swap__meta">{o.equipamento}</span>}
            </button>
          ))}
          {state.options.length > 0 && (
            <p className="ex-swap__hint">{todayOn && scope === 'hoje' ? t('Só hoje: o plano não muda e amanhã o exercício original volta.') : t('A troca vale daqui pra frente; o histórico do exercício atual fica guardado.')}</p>
          )}
        </div>
      )}
    </div>
  );
}
