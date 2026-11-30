import { todayName } from '../data/treinoData';
import { fmtDate, daysUntil, getWeekStart, parseLocalDate } from '../lib/utils';
import { fmtVolume } from '../lib/workoutHistory';
import { MUSCLE_LABELS } from '../data/bodyMuscleMap';
import { t, tFoco, locale } from '../lib/i18n';

// Card "Semana atual": treinos feitos, faixa dos dias, volume e validade do ciclo.
const WEEK_ORDER = ['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado', 'Domingo'];
// Dia do mês de cada dia da semana atual (segunda a domingo), para a faixa.
function dayOfMonth(dia) {
  const i = WEEK_ORDER.indexOf(dia);
  if (i < 0) return '';
  const d = parseLocalDate(getWeekStart());
  d.setDate(d.getDate() + i);
  return d.getDate();
}

// Leitura da carga de treino (lib/trainingLoad.js): a semana contra o ritmo das quatro anteriores.
function loadText(load) {
  const x = load.ratio.toLocaleString(locale);
  switch (load.status) {
    case 'low': return t('Carga de treino abaixo do seu ritmo ({x}× a média): boa semana para recuperar ou retomar.', { x });
    case 'high': return t('Carga de treino acima do seu ritmo ({x}× a média): vá com atenção ao sono e à recuperação.', { x });
    case 'spike': return t('Carga de treino muito acima do seu ritmo ({x}× a média): risco maior de lesão, reduza se sentir dor.', { x });
    default: return t('Carga de treino no seu ritmo ({x}× a média).', { x });
  }
}

export default function WeekProgressCard({ workDays, done, total, isDayDone, missedSet, volume, load = null, planStartDate, planEndDate, planExpired, planByTrainer, muscles = [] }) {
  return (
    <div className="progress-card">
      <div className="progress-card__row">
        <span className="progress-card__label">{t('Semana atual')}</span>
        <span className="progress-card__count">{t('{done}/{total} treinos', { done, total })}</span>
      </div>
      <div className="week-strip">
        {workDays.map(d => {
          const isDone = isDayDone(d.dia);
          const isToday = d.dia === todayName();
          const isMissed = missedSet.has(d.dia);
          let status = '';
          if (isDone) status = t('(concluído)');
          else if (isMissed) status = t('(ficou para trás)');
          return (
            <div
              key={d.dia}
              className={`week-strip__day${isDone ? ' week-strip__day--done' : ''}${isToday ? ' week-strip__day--today' : ''}${isMissed ? ' week-strip__day--missed' : ''}`}
              title={`${t(d.dia)} — ${tFoco(d.foco)}${status}`}
            >
              <span className="week-strip__dot" aria-hidden="true">{isDone ? '✓' : dayOfMonth(d.dia)}</span>
              <span className="week-strip__label">{t(d.dia).slice(0, 3)}</span>
            </div>
          );
        })}
      </div>
      {volume?.now > 0 && (
        <p className="progress-card__volume">
          {t('Volume da semana: {v}', { v: fmtVolume(volume.now) })}
          {volume.deltaPct != null && (
            <span className={volume.deltaPct >= 0 ? 'progress-card__delta--up' : 'progress-card__delta--down'}>
              {' · '}{t('{sinal}{pct}% vs. o mesmo ponto da semana passada', { sinal: volume.deltaPct > 0 ? '+' : '', pct: volume.deltaPct })}
            </span>
          )}
        </p>
      )}
      {load && (
        <p className={`progress-card__load progress-card__load--${load.status}`} title={t('Séries da semana ponderadas pelo esforço (RIR), contra a média das 4 semanas anteriores')}>
          {loadText(load)}
        </p>
      )}
      {muscles.length > 0 && (
        <p className="progress-card__muscles" aria-label={t('Séries da semana por músculo, abaixo da faixa de referência')}>
          <span className="progress-card__muscles-label">{t('Séries na semana:')}</span>
          {muscles.slice(0, 4).map(m => (
            <span key={m.muscle} className="progress-card__chip">{MUSCLE_LABELS[m.muscle]} {m.count}/{m.min}</span>
          ))}
        </p>
      )}
      {planEndDate && !planExpired && (
        <p className="progress-card__cycle">
          {t('📅 Treino válido de {v1} até {v2} ({v3}d restantes){v4}', { v1: planStartDate ? fmtDate(planStartDate) : '—', v2: fmtDate(planEndDate), v3: Math.max(0, daysUntil(planEndDate)), v4: planByTrainer ? '' : ` · ${t('atualizado automaticamente ao vencer')}` })}
        </p>
      )}
    </div>
  );
}
