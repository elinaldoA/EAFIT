import { MUSCLE_LABELS } from '../data/bodyMuscleMap';
import { useEffect, useState } from 'react';
import { isCoachAvailable, coachSpeakText, coachStop } from '../lib/coach';
import { t, tEx, tFoco, locale } from '../lib/i18n';

const kg = n => n.toLocaleString(locale);
const muscles = list => list.map(m => MUSCLE_LABELS[m]).join(t(' e '));

function leadText(c) {
  switch (c.kind) {
    case 'low_energy': return t('Energia e sono baixos hoje. Um treino curto ainda conta para a semana.');
    case 'sore': return t('Ontem já teve bastante volume de {musculos}. Comece leve e não busque recorde nesse músculo hoje.', { musculos: muscles(c.muscles) });
    case 'deload_checkin': return t('Seu check-in mostra energia e sono baixos há {n} dias (média {avg} de 5). Vale uma semana leve: cerca de 60% das séries, mesma carga e sem ir à falha.', { n: c.days, avg: c.avg });
    case 'deload_week': return c.source === 'checkin'
      ? t('Semana leve ativada pelo seu check-in: cerca de 60% das séries, mesma carga e sem ir à falha.')
      : c.source === 'plan'
      ? t('Esta é a semana leve do seu plano: cerca de 60% das séries, mesma carga e sem ir à falha.')
      : t('{n} semanas seguidas de treino puxado. Esta é a semana leve: cerca de 60% das séries, mesma carga e sem ir à falha.', { n: c.weeks });
    case 'deload_plateaus': return t('{n} exercícios de hoje estão parados há 3 treinos. Vale uma semana leve, com cerca de 60% das séries e a mesma carga.', { n: c.count });
    case 'ready': return c.energized
      ? (c.count === 1 ? t('Energia alta e 1 exercício pronto para subir carga. Dia de recorde.') : t('Energia alta e {n} exercícios prontos para subir carga. Dia de recorde.', { n: c.count }))
      : (c.count === 1 ? t('1 exercício pronto para subir carga hoje.') : t('{n} exercícios prontos para subir carga hoje.', { n: c.count }));
    case 'done': return t('Treino de hoje feito. Agora é recuperar: proteína, água e sono.');
    case 'catchup': return t('Hoje está livre e o treino de {dia} ({foco}) ficou para trás.', { dia: t(c.day.dia), foco: tFoco(c.day.foco) });
    default: return null;
  }
}

function noteText(n) {
  switch (n.kind) {
    case 'up': return t('{nome}: suba para {carga} kg (fez {reps} reps com {antes} kg).', { nome: tEx(n.nome), carga: kg(n.suggestedCarga), reps: n.lastReps, antes: kg(n.lastCarga) });
    case 'stuck': return t('{nome}: parado em {carga} kg. Tente {deload} kg e volte a subir.', { nome: tEx(n.nome), carga: kg(n.lastCarga), deload: kg(n.suggestedDeload) });
    case 'load_spike': return t('Carga de treino {x}× acima do seu ritmo das últimas semanas. Priorize sono e técnica e deixe os recordes para depois.', { x: n.ratio.toLocaleString(locale) });
    case 'missed_tomorrow': return t('{dia} ({foco}) ficou para trás. Dá para recuperar amanhã.', { dia: t(n.day.dia), foco: tFoco(n.day.foco) });
    case 'behind': return t('Pouco volume na semana: {musculos}.', { musculos: muscles(n.muscles) });
    default: return null;
  }
}

// Leitura do dia dentro do cartão "Treino de hoje" (ver lib/trainingCoach.js):
// uma frase, até três observações e no máximo um botão.
// onDeload / onUndoDeload: semana leve pedida pelo check-in (lib/readiness.js).
export default function TrainingCoach({ coach, onQuick, onCatchup, onDeload = null, onUndoDeload = null }) {
  const [speaking, setSpeaking] = useState(false);
  // Sai da tela falando? Para a voz (a leitura é do assistente, não do treino).
  useEffect(() => () => { coachStop(); }, []);
  if (!coach) return null;
  const lead = leadText(coach);
  const notes = coach.notes.map(noteText).filter(Boolean);
  if (!lead && !notes.length) return null;

  // "Ouvir": lê a frase do dia e as observações, com a voz do treinador.
  async function handleListen() {
    if (speaking) { coachStop(); setSpeaking(false); return; }
    setSpeaking(true);
    try {
      await coachSpeakText([lead, ...notes].filter(Boolean).join(' '));
    } catch (err) {
      console.error('coachSpeakText:', err);
    } finally {
      setSpeaking(false);
    }
  }

  return (
    <div className="train-coach">
      {lead && <p className={`coach__pace${coach.tone ? ` coach__pace--${coach.tone}` : ''}`}>{lead}</p>}
      {notes.length > 0 && (
        <ul className="train-coach__notes">
          {notes.map(text => <li key={text}>{text}</li>)}
        </ul>
      )}
      {coach.kind === 'low_energy' && coach.offerQuick && onQuick && (
        <button type="button" className="btn btn--outline btn--full" onClick={onQuick}>{t('⏱ Fazer a versão de 30 min')}</button>
      )}
      {isCoachAvailable() && (
        <button type="button" className="btn btn--ghost btn--sm train-coach__listen" aria-pressed={speaking} onClick={handleListen}>
          {speaking ? t('⏹ Parar') : t('🔊 Ouvir')}
        </button>
      )}
      {coach.kind === 'deload_checkin' && onDeload && (
        <button type="button" className="btn btn--outline btn--full" onClick={onDeload}>{t('🌿 Aplicar semana leve nesta semana')}</button>
      )}
      {coach.kind === 'deload_week' && coach.source === 'checkin' && onUndoDeload && (
        <button type="button" className="btn btn--ghost btn--full" onClick={onUndoDeload}>{t('Voltar ao volume normal')}</button>
      )}
      {coach.kind === 'catchup' && (
        <button type="button" className="btn btn--primary btn--full" onClick={() => onCatchup(coach.day.dia)}>
          {t('⚡ Recuperar treino de {dia}', { dia: t(coach.day.dia) })}
        </button>
      )}
    </div>
  );
}
