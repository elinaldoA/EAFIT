import { useEffect, useMemo, useState } from 'react';
import { todayDate } from '../../data/treinoData';
import { useAuth } from '../../context/useAuth';
import { goTo } from '../../lib/appNav';
import { activePause, pausedDaySet, formatDayBR } from '../../lib/pause';
import { t } from '../../lib/i18n';
import { useWalks } from './useWalks';
import { useDeviceSteps } from './useDeviceSteps';
import {
  dayTotals, walkStreak, weekTrail, weekSummary, readStepGoal, formatSteps, formatKm, WEEKLY_GOAL_MIN, dayMet,
} from './walks';
import WalkTrail from './WalkTrail';
import PendingWalksCard from './PendingWalksCard';
import PushPrompt from '../../components/PushPrompt';
import { setLiveWalk, startWalk, getLiveWalk } from './liveWalk';
import { usePermissionPrimer } from '../../hooks/usePermissionPrimer';

// Aba Início do EAFIT Walk: passos de hoje contra a meta, a semana em trilha,
// a sequência de dias e os minutos da semana.
export default function WalkHomePage() {
  const { user } = useAuth();
  const { walks, error } = useWalks();
  const [today, setToday] = useState(todayDate);
  const goal = readStepGoal();
  const health = useDeviceSteps();
  const { ensure, primer } = usePermissionPrimer();
  const device = health.steps;

  // Virou a meia-noite com o app aberto: o "hoje" acompanha.
  useEffect(() => {
    const id = setInterval(() => setToday(todayDate()), 60000);
    return () => clearInterval(id);
  }, []);

  const view = useMemo(() => {
    if (!walks) return null;
    const tot = dayTotals(walks, device).get(today);
    const paused = pausedDaySet(user?.user_metadata?.pauses);
    return {
      steps: tot?.steps || 0,
      met: dayMet(tot, goal),
      trail: weekTrail(walks, today, goal, paused, device),
      week: weekSummary(walks, today),
      streak: walkStreak(walks, today, goal, paused, device),
      first: walks.length === 0,
    };
  }, [walks, today, goal, user, device]);

  const pause = activePause(user?.user_metadata, today);
  const record = () => goTo({ tab: 'caminhar' });
  // Explica localização e atividade física antes dos pedidos do sistema.
  const start = async () => { await ensure(['location', 'activity']); if (!getLiveWalk()) setLiveWalk(startWalk()); };

  if (error && !walks) {
    return <section id="page-inicio" className="page active walk-page"><PendingWalksCard /><p className="walk-note" role="alert">{t('Não foi possível carregar suas caminhadas. Tente de novo em instantes.')}</p></section>;
  }
  if (!view) return <section id="page-inicio" className="page active" aria-busy="true" />;

  const left = Math.max(0, goal - view.steps);
  return (
    <section id="page-inicio" className="page active walk-page">
      {primer}
      <PendingWalksCard />
      <div className="walk-hero">
        <span className="walk-hero__label">{t('Passos hoje')}</span>
        <strong className="walk-hero__value">{formatSteps(view.steps)}</strong>
        <span className="walk-hero__hint">
          {view.met ? t('Meta do dia batida') : t('Faltam {n} para a meta de {goal}', { n: formatSteps(left), goal: formatSteps(goal) })}
        </span>
        <WalkTrail days={view.trail} />
      </div>

      {health.state === 'off' && (
        <div className="walk-card">
          <strong>{t('Conte os passos do dia inteiro')}</strong>
          <span className="walk-card__hint">{t('Ligue o Health Connect e a meta passa a contar também o que você anda fora das caminhadas. O app só lê os passos, no seu aparelho: eles não são enviados aos nossos servidores.')}</span>
          <button type="button" className="btn btn--outline btn--sm" disabled={health.busy} onClick={health.connect}>
            {health.busy ? t('Conectando…') : t('Conectar Health Connect')}
          </button>
        </div>
      )}

      {view.first ? (
        <div className="walk-card walk-empty">
          <strong>{t('Sua primeira caminhada')}</strong>
          <p>{t('Caminhe com o GPS ligado ou registre à mão quanto tempo você caminhou, e acompanhe a meta da semana.')}</p>
          <button type="button" className="btn btn--primary" onClick={start}>{t('Iniciar caminhada')}</button>
          <button type="button" className="btn btn--ghost" onClick={record}>{t('Registrar à mão')}</button>
        </div>
      ) : (
        <>
          <div className="walk-card walk-streak">
            <div>
              <strong className="walk-streak__n">{view.streak === 1 ? t('1 dia') : t('{n} dias', { n: view.streak })}</strong>
              <span className="walk-card__hint">{pause ? t('de sequência · em pausa até {d}', { d: formatDayBR(pause.to) }) : t('de sequência batendo a meta')}</span>
            </div>
          </div>
          <div className="walk-card">
            <span className="walk-card__label">{t('Minutos na semana')}</span>
            <strong className="walk-card__value">{t('{min} de {goal} min', { min: view.week.minutes, goal: WEEKLY_GOAL_MIN })}</strong>
            <div className="walk-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={view.week.pct} aria-label={t('Minutos na semana')}>
              <i style={{ width: `${view.week.pct}%` }} />
            </div>
            <span className="walk-card__hint">
              {view.week.pct >= 100 ? t('Meta da semana batida') : view.week.count === 1
                  ? t('1 caminhada · {km} km', { km: formatKm(view.week.meters) })
                  : t('{n} caminhadas · {km} km', { n: view.week.count, km: formatKm(view.week.meters) })}
            </span>
          </div>
          <button type="button" className="btn btn--primary btn--block" onClick={start}>{t('Iniciar caminhada')}</button>
          <button type="button" className="btn btn--ghost btn--block" onClick={record}>{t('Registrar à mão')}</button>
        </>
      )}

      <PushPrompt sport="caminhada" />
    </section>
  );
}
