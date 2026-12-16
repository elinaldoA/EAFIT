import { useCallback, useEffect, useMemo, useState } from 'react';
import { goTo } from '../../lib/appNav';
import { pausedDaySet } from '../../lib/pause';
import { todayDate } from '../../data/treinoData';
import { readPref, writePref } from '../corrida/runPrefs';
import { t } from '../../lib/i18n';
import { useDeviceSteps } from './useDeviceSteps';
import {
  WALK_SAVED_EVENT, WALK_AUTOPAUSE_KEY, WALK_VOICE_KEY, DEFAULT_STEP_GOAL, fetchWalks, dayTotals, walkStreak,
  readStepGoal, writeStepGoal, formatSteps, formatKm,
} from './walks';

// Perfil de quem está no módulo de caminhada: o que o app mostra no lugar dos
// cartões de treino, nutrição e peso (PerfilPage.jsx).

// Resumo do topo, já em texto: passos de hoje, dias seguidos (pela meta) e km no
// total. Recarrega quando uma caminhada é salva; sem a lista, '–'.
export function useWalkProfileStats(active, user, stepGoal) {
  const [walks, setWalks] = useState(null);
  const { steps: device } = useDeviceSteps(active);
  const load = useCallback(async () => {
    if (!user) return;
    try { setWalks(await fetchWalks(user.id)); } catch (err) { console.error('useWalkProfileStats:', err); }
  }, [user]);

  useEffect(() => {
    if (!active) return undefined;
    load();
    window.addEventListener(WALK_SAVED_EVENT, load);
    return () => window.removeEventListener(WALK_SAVED_EVENT, load);
  }, [active, load]);

  const pauses = user?.user_metadata?.pauses;
  return useMemo(() => {
    const labels = { weekLabel: t('passos hoje'), totalLabel: t('km no total') };
    if (!walks) return { week: '–', streak: '–', total: '–', ...labels };
    const today = todayDate();
    const steps = dayTotals(walks, device).get(today)?.steps || 0;
    const days = walkStreak(walks, today, stepGoal, pausedDaySet(pauses), device);
    const meters = walks.reduce((sum, w) => sum + (w.distance_m || 0), 0);
    return {
      week: formatSteps(steps),
      streak: days === 1 ? t('1 dia') : t('{v1} dias', { v1: days }),
      total: formatKm(meters),
      ...labels,
    };
  }, [walks, pauses, stepGoal, device]);
}

// Meta diária de passos (fica no aparelho).
export function WalkGoalSection({ goal, onSaved }) {
  const [draft, setDraft] = useState(String(goal));
  const [error, setError] = useState('');
  function save() {
    if (!writeStepGoal(draft)) return setError(t('Use uma meta entre 1.000 e 50.000 passos.'));
    setError('');
    const next = readStepGoal();
    setDraft(String(next));
    onSaved(next);
  }
  return (
    <>
      <div className="profile-field">
        <label className="profile-field__label" htmlFor="walkProfileGoal">{t('Passos por dia')}</label>
        <input
          type="number" id="walkProfileGoal" inputMode="numeric" className="input input--sm run-num"
          placeholder={String(DEFAULT_STEP_GOAL)} min="1000" max="50000" step="500"
          value={draft} onChange={e => setDraft(e.target.value)} aria-describedby="walkProfileGoalHint"
        />
        <p className="profile-field__hint" id="walkProfileGoalHint" role={error ? 'alert' : undefined}>
          {error || t('Padrão: {n} passos. 30 minutos caminhando também fecham o dia.', { n: formatSteps(DEFAULT_STEP_GOAL) })}
        </p>
      </div>
      <button type="button" className="btn btn--primary btn--full" onClick={save}>{t('Salvar meta')}</button>
    </>
  );
}

// Preferências que valem neste aparelho, usadas ao caminhar.
export function WalkPrefsSection() {
  const [autoPause, setAutoPause] = useState(() => readPref(WALK_AUTOPAUSE_KEY));
  const [voice, setVoice] = useState(() => readPref(WALK_VOICE_KEY));
  return (
    <>
      <div className="profile-field profile-field--row">
        <label className="profile-field__label" htmlFor="walkPref-voice">{t('Aviso por voz a cada km e a cada 10 minutos')}</label>
        <input
          type="checkbox" id="walkPref-voice" checked={voice}
          onChange={e => { writePref(WALK_VOICE_KEY, e.target.checked); setVoice(e.target.checked); }}
        />
      </div>
      <div className="profile-field profile-field--row">
        <label className="profile-field__label" htmlFor="walkPref-autopause">{t('Pausa automática quando você para (precisa do GPS)')}</label>
        <input
          type="checkbox" id="walkPref-autopause" checked={autoPause}
          onChange={e => { writePref(WALK_AUTOPAUSE_KEY, e.target.checked); setAutoPause(e.target.checked); }}
        />
      </div>
      <span className="profile-field__hint">{t('Vale só neste aparelho.')}</span>
    </>
  );
}

// Atalhos para o que mora nas abas do EAFIT Walk.
export function WalkShortcuts() {
  const cards = [
    ['🗺️', t('Minhas rotas'), t('Percursos repetidos e planejador de rota'), { tab: 'caminhar' }],
    ['🛡️', t('Zonas de privacidade'), t('Lugares escondidos do mapa e do cartão'), { tab: 'voce' }],
    ['🏅', t('Medalhas e desafios'), t('Suas conquistas e os desafios da comunidade'), { tab: 'desafios' }],
  ];
  return (
    <>
      {cards.map(([icon, title, summary, target]) => (
        <button key={title} type="button" className="shortcut-card" onClick={() => goTo(target)}>
          <span className="collapse__icon" aria-hidden="true">{icon}</span>
          <span className="collapse__text">
            <span className="collapse__title">{title}</span>
            <span className="collapse__summary">{summary}</span>
          </span>
          <span className="collapse__chevron" aria-hidden="true">›</span>
        </button>
      ))}
    </>
  );
}
