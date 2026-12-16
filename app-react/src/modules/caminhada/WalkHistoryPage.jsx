import { useMemo, useState } from 'react';
import { useAuth } from '../../context/useAuth';
import { useToast } from '../../context/useToast';
import { todayDate } from '../../data/treinoData';
import { fmtDate } from '../../lib/utils';
import { useDeferredRemoval } from '../../lib/useDeferredRemoval';
import { t } from '../../lib/i18n';
import { pausedDaySet } from '../../lib/pause';
import PrivacyZones from '../corrida/PrivacyZones';
import RunVideoShare, { canMakeVideo } from '../corrida/RunVideoShare';
import { useWalks } from './useWalks';
import { useDeviceSteps } from './useDeviceSteps';
import WalkEditForm from './WalkEditForm';
import {
  deleteWalk, applyZonesToWalks, WALK_SAVED_EVENT, evolution, bestStreak, readStepGoal, formatSteps, formatKm, formatDuration,
} from './walks';

const WEEKDAYS = () => [t('segunda'), t('terça'), t('quarta'), t('quinta'), t('sexta'), t('sábado'), t('domingo')];

// Aba Você: evolução das últimas 4 semanas e histórico, com
// opção de apagar (some na hora e dá 6 s para desfazer).
export default function WalkHistoryPage() {
  const { user } = useAuth();
  const toast = useToast();
  const { walks: all, error } = useWalks();
  const removal = useDeferredRemoval();
  const { steps: device } = useDeviceSteps();
  const [editing, setEditing] = useState(null); // id da caminhada em edição
  const [videoWalk, setVideoWalk] = useState(null);
  const today = todayDate();
  const walks = useMemo(() => (all ? all.filter(w => !removal.hidden.has(w.id)) : all), [all, removal.hidden]);
  const stats = useMemo(() => (walks ? {
    ev: evolution(walks, today, device), best: bestStreak(walks, readStepGoal(), pausedDaySet(user?.user_metadata?.pauses), device),
  } : null), [walks, today, user, device]);

  function remove(w) {
    removal.schedule(w.id, async () => {
      try { await deleteWalk(user.id, w.id); } catch (err) {
        console.error('deleteWalk:', err);
        toast(t('Não foi possível apagar. Tente de novo.'));
      }
    });
    toast(t('Caminhada apagada'), 6000, { action: { label: t('Desfazer'), onClick: () => removal.undo(w.id) } });
  }

  if (error && !all) return <section id="page-voce" className="page active"><p className="walk-note" role="alert">{t('Não foi possível carregar suas caminhadas. Tente de novo em instantes.')}</p></section>;
  if (!walks) return <section id="page-voce" className="page active" aria-busy="true" />;

  const { ev, best } = stats;
  const max = Math.max(1, ...ev.weeks);
  return (
    <section id="page-voce" className="page active walk-page">
      <h2 className="walk-title">{t('Você')}</h2>
      {walks.length === 0 ? (
        <div className="walk-card walk-empty">
          <strong>{t('Nada por aqui ainda')}</strong>
          <p>{t('Suas caminhadas aparecem aqui, com a evolução do mês.')}</p>
        </div>
      ) : (
        <>
          <div className="walk-card">
            <span className="walk-card__label">{t('Média diária nas últimas 4 semanas')}</span>
            <strong className="walk-card__value">{t('{n} passos', { n: formatSteps(ev.avg) })}</strong>
            {ev.deltaPct !== null && (
              <span className={`walk-card__hint${ev.deltaPct >= 0 ? ' walk-card__hint--up' : ''}`}>
                {ev.deltaPct >= 0 ? t('+{n}% sobre as 4 semanas anteriores', { n: ev.deltaPct }) : t('{n}% sobre as 4 semanas anteriores', { n: ev.deltaPct })}
              </span>
            )}
            <div className="walk-weeks" role="img" aria-label={t('Média diária de passos em cada uma das últimas 4 semanas')}>
              {ev.weeks.map((v, i) => (
                <div key={i}><i style={{ height: `${Math.max(4, Math.round((v / max) * 64))}px` }} />{t('sem {n}', { n: i + 1 })}</div>
              ))}
            </div>
          </div>
          <div className="walk-card walk-pair">
            <div><strong>{best === 1 ? t('1 dia') : t('{n} dias', { n: best })}</strong><span>{t('maior sequência')}</span></div>
            <div><strong>{ev.bestWeekday === null ? '—' : WEEKDAYS()[ev.bestWeekday]}</strong><span>{t('seu melhor dia')}</span></div>
          </div>
        </>
      )}
      <PrivacyZones
        apply={applyZonesToWalks} savedEvent={WALK_SAVED_EVENT} noun="caminhadas"
        hint={t('O percurso nunca aparece no mapa perto destes lugares, além dos 200 m do começo e do fim de toda caminhada. Vale também para as caminhadas já salvas.')}
      />
      {walks.length > 0 && (
        <div className="walk-card">
          <span className="walk-card__label">{t('Últimas caminhadas')}</span>
          <ul className="walk-list">
            {walks.slice(0, 30).map(w => (
              editing === w.id ? (
                <li key={w.id} className="walk-list__editing"><WalkEditForm walk={w} onClose={() => setEditing(null)} /></li>
              ) : (
              <li key={w.id}>
                <div>
                  <strong>{fmtDate(w.walk_date)}</strong>
                  <span>{[formatDuration(w.duration_s), w.distance_m ? `${formatKm(w.distance_m)} km` : null, w.notes].filter(Boolean).join(' · ')}</span>
                </div>
                <div className="walk-list__actions">
                  {canMakeVideo(w) && (
                    <button type="button" className="btn btn--ghost btn--sm" onClick={() => setVideoWalk(w)} aria-label={t('Criar vídeo da caminhada de {d}', { d: fmtDate(w.walk_date) })}>{t('🎬 Vídeo')}</button>
                  )}
                  <button type="button" className="btn btn--ghost btn--sm" onClick={() => setEditing(w.id)} aria-label={t('Editar caminhada de {d}', { d: fmtDate(w.walk_date) })}>{t('Editar')}</button>
                  <button type="button" className="btn btn--ghost btn--sm" onClick={() => remove(w)} aria-label={t('Apagar caminhada de {d}', { d: fmtDate(w.walk_date) })}>{t('Apagar')}</button>
                </div>
              </li>
              )
            ))}
          </ul>
        </div>
      )}
      {videoWalk && <RunVideoShare kind="walk" run={videoWalk} onClose={() => setVideoWalk(null)} />}
    </section>
  );
}
