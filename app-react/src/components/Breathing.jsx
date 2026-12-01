import { useCallback, useEffect, useMemo, useState } from 'react';
import { todayDate } from '../data/treinoData';
import { useToast } from '../context/useToast';
import { addDays } from '../lib/pause';
import {
  TECHNIQUES, DURATIONS_MIN, techniqueByKey, readPrefs, savePrefs, fetchBreathing, saveBreathing, summarizeBreathing,
  markPracticedToday,
} from '../lib/breathing';
import { normalizeTime } from '../lib/supplements';
import { isVoiceSupported } from '../lib/voice';
import BreathingSession from './BreathingSession';
import { t } from '../lib/i18n';

// Respiração e relaxamento (Evolução → Corpo): escolhe a técnica e a duração,
// abre a sessão guiada e guarda quanto tempo a pessoa respirou na semana.
export default function Breathing({ userId }) {
  const toast = useToast();
  const today = todayDate();
  const [prefs, setPrefs] = useState(readPrefs);
  const [rows, setRows] = useState(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let active = true;
    fetchBreathing(userId, addDays(today, -13))
      .then(r => { if (active) setRows(r); })
      .catch(err => { console.error('fetchBreathing:', err); if (active) setRows([]); });
    return () => { active = false; };
  }, [userId, today]);

  const [remindText, setRemindText] = useState(prefs.remindAt);
  const technique = techniqueByKey(prefs.technique);
  const week = useMemo(() => summarizeBreathing(rows || [], today, 7), [rows, today]);

  function update(patch) {
    const next = { ...prefs, ...patch };
    setPrefs(next);
    savePrefs(next);
  }

  function handleRemind(on) {
    update({ remind: on });
    if (on && localStorage.getItem('reminders_enabled') !== 'true') toast(t('Ative os lembretes em Perfil para receber o aviso.'));
  }

  function handleRemindTime() {
    const n = normalizeTime(remindText);
    if (!n) { setRemindText(prefs.remindAt); toast(t('Horário inválido. Use algo como 21:30.')); return; }
    setRemindText(n);
    update({ remindAt: n });
  }

  const handleFinished = useCallback(async seconds => {
    try {
      const saved = await saveBreathing(userId, todayDate(), prefs.technique, seconds);
      if (saved) {
        markPracticedToday(todayDate());
        setRows(await fetchBreathing(userId, addDays(todayDate(), -13)));
        toast(t('🧘 Sessão registrada'));
      }
    } catch (err) {
      console.error('saveBreathing:', err);
      toast(t('❌ Não foi possível registrar a sessão.'));
    }
  }, [userId, prefs.technique, toast]);

  if (!rows) return null;

  return (
    <div className="dash-card">
      <div className="dash-card__title">{t('🧘 Respiração e relaxamento')}</div>

      <div className="dash-stats-grid">
        <div className="stat-card">
          <span className="stat-card__value">{week.sessions}</span>
          <span className="stat-card__label">{t('Sessões (7 dias)')}</span>
        </div>
        <div className="stat-card">
          <span className="stat-card__value">{week.minutes} min</span>
          <span className="stat-card__label">{t('Tempo respirando')}</span>
        </div>
        <div className="stat-card">
          <span className="stat-card__value">{week.days}</span>
          <span className="stat-card__label">{t('Dias com prática')}</span>
        </div>
      </div>

      <div className="measure-chips" role="group" aria-label={t('Técnica de respiração')} style={{ marginTop: 12 }}>
        {TECHNIQUES.map(x => (
          <button
            key={x.key} type="button" aria-pressed={prefs.technique === x.key}
            className={prefs.technique === x.key ? 'recap__btn recap__btn--active' : 'recap__btn'}
            onClick={() => update({ technique: x.key })}
          >{x.emoji} {x.name}</button>
        ))}
      </div>
      <p className="dash-card__subtitle">{technique.desc}</p>

      <div className="measure-chips" role="group" aria-label={t('Duração')}>
        {DURATIONS_MIN.map(m => (
          <button
            key={m} type="button" aria-pressed={prefs.minutes === m}
            className={prefs.minutes === m ? 'recap__btn recap__btn--active' : 'recap__btn'}
            onClick={() => update({ minutes: m })}
          >{m} min</button>
        ))}
      </div>

      <label style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '8px 0' }}>
        <input type="checkbox" checked={prefs.cues} onChange={e => update({ cues: e.target.checked })} />
        <span>{t('Som e vibração suaves a cada fase')}</span>
      </label>

      {isVoiceSupported() && (
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '8px 0' }}>
          <input type="checkbox" checked={prefs.voice} onChange={e => update({ voice: e.target.checked })} />
          <span>{t('Voz dizendo "inspire", "segure" e "expire"')}</span>
        </label>
      )}

      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', margin: '8px 0' }}>
        <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <input type="checkbox" checked={prefs.remind} onChange={e => handleRemind(e.target.checked)} />
          <span>{t('Lembrar de respirar todo dia às')}</span>
        </label>
        <input
          type="text" inputMode="numeric" className="input input--sm" style={{ width: '7.5rem' }} aria-label={t('Horário do lembrete')}
          value={remindText} onChange={e => setRemindText(e.target.value)} onBlur={handleRemindTime}
        />
      </div>
      {prefs.remind && localStorage.getItem('reminders_enabled') !== 'true' && (
        <p className="dash-card__subtitle">{t('Para receber o lembrete, ative os lembretes em Perfil.')}</p>
      )}

      <button type="button" className="btn btn--primary btn--sm" onClick={() => setOpen(true)}>{t('Começar sessão')}</button>

      {open && (
        <BreathingSession
          technique={technique} minutes={prefs.minutes} cues={prefs.cues} voice={prefs.voice}
          onClose={() => setOpen(false)} onFinished={handleFinished}
        />
      )}
    </div>
  );
}
