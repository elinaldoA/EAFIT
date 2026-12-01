import { useEffect, useMemo, useState } from 'react';
import { todayDate } from '../data/treinoData';
import { useToast } from '../context/useToast';
import { addDays } from '../lib/pause';
import { fmtDate } from '../lib/utils';
import {
  SLEEP_QUALITY, DEFAULT_GOAL_MIN, minutesBetween, windDownTime, readSleepPrefs, saveSleepPrefs, fmtSleep, readSleepGoal, saveSleepGoal,
  fetchSleep, saveSleep, deleteSleep, summarizeSleep, sleepSeries, recoveryTip,
} from '../lib/sleep';
import BreathingButton from './BreathingButton';
import { t, decimal } from '../lib/i18n';

const GOALS = [360, 420, 450, 480, 540];
const LEVEL_LABEL = { good: () => t('Em dia'), ok: () => t('Quase lá'), low: () => t('Abaixo da meta') };

// Sono e recuperação (Dashboard → Corpo): registro da noite, média e dívida de
// sono da semana, gráfico de 14 noites e uma dica de recuperação que considera
// os treinos recentes. Os dados são privados do usuário.
export default function SleepRecovery({ userId, workouts = [] }) {
  const toast = useToast();
  const today = todayDate();
  const [rows, setRows] = useState(null);
  const [goal, setGoal] = useState(readSleepGoal);
  const [date, setDate] = useState(today);
  const [prefs, setPrefs] = useState(readSleepPrefs);
  const [bed, setBed] = useState(prefs.bedAt);
  const [wake, setWake] = useState(prefs.wakeAt);
  const [quality, setQuality] = useState(0);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    fetchSleep(userId, addDays(today, -60))
      .then(r => { if (active) setRows(r); })
      .catch(err => { console.error('fetchSleep:', err); if (active) setRows([]); });
    return () => { active = false; };
  }, [userId, today]);

  const summary = useMemo(() => summarizeSleep(rows || [], goal, today), [rows, goal, today]);
  const series = useMemo(() => sleepSeries(rows || [], today, 14), [rows, today]);
  const lastNight = useMemo(() => {
    const last = [...(rows || [])].reverse().find(r => r.sleep_date <= today && r.sleep_date >= addDays(today, -1));
    return last ? Number(last.minutes) : null;
  }, [rows, today]);
  const hardTrainings = useMemo(() => {
    const since = addDays(today, -2);
    return workouts.filter(w => w.completed && w.workout_date >= since && w.workout_date <= today).length;
  }, [workouts, today]);

  function pickDate(value) {
    setDate(value);
    const existing = (rows || []).find(r => r.sleep_date === value);
    if (existing) {
      // Só a duração fica guardada: mantém a hora de acordar e recalcula a de dormir.
      const w = Number(wake.slice(0, 2)) * 60 + Number(wake.slice(3, 5));
      const b = (((w - existing.minutes) % 1440) + 1440) % 1440;
      setBed(`${String(Math.floor(b / 60)).padStart(2, '0')}:${String(b % 60).padStart(2, '0')}`);
    }
    setQuality(existing?.quality || 0);
  }

  async function handleSave() {
    const minutes = minutesBetween(bed, wake);
    if (minutes === null) { toast(t('Informe a hora de dormir e a de acordar (de 30 min a 18 h de sono)')); return; }
    setSaving(true);
    try {
      await saveSleep(userId, date, { minutes, quality });
      updatePrefs({ bedAt: bed, wakeAt: wake });
      setRows(await fetchSleep(userId, addDays(today, -60)));
      toast(t('😴 Sono registrado'));
    } catch (err) {
      console.error('saveSleep:', err);
      toast(t('❌ Não foi possível salvar o sono.'));
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    setSaving(true);
    try {
      await deleteSleep(userId, date);
      setRows(await fetchSleep(userId, addDays(today, -60)));
      setQuality(0);
      toast(t('Registro apagado'));
    } catch (err) {
      console.error('deleteSleep:', err);
      toast(t('❌ Não foi possível apagar.'));
    } finally {
      setSaving(false);
    }
  }

  function updatePrefs(patch) {
    const next = { ...prefs, ...patch };
    setPrefs(next);
    saveSleepPrefs(next);
  }

  function changeGoal(min) {
    setGoal(min);
    saveSleepGoal(min);
  }

  if (!rows) return null;
  const duration = minutesBetween(bed, wake);
  const hasDate = rows.some(r => r.sleep_date === date);
  const maxMin = Math.max(goal, ...series.map(p => p.minutes || 0));
  const goalPct = (goal / maxMin) * 100;

  return (
    <div className="dash-card">
      <div className="dash-card__title">{t('😴 Sono e recuperação')}</div>

      <div className="dash-stats-grid">
        <div className="stat-card">
          <span className="stat-card__value">{summary.avgMin == null ? '—' : fmtSleep(summary.avgMin)}</span>
          <span className="stat-card__label">{t('Média (7 dias)')}</span>
        </div>
        <div className="stat-card">
          <span className="stat-card__value">{summary.nights ? fmtSleep(summary.debtMin) : '—'}</span>
          <span className="stat-card__label">{t('Sono em falta')}</span>
        </div>
        <div className="stat-card">
          <span className="stat-card__value">{summary.quality == null ? '—' : `${decimal(summary.quality)}/5`}</span>
          <span className="stat-card__label">{t('Qualidade média')}</span>
        </div>
      </div>

      <p className="recap__delta" style={{ marginTop: 8 }}>
        {summary.level && <strong>{LEVEL_LABEL[summary.level]()}. </strong>}
        {recoveryTip({ lastNight, summary, goalMin: goal, hardTrainings })}
      </p>

      <BreathingButton technique="478" minutes={3} label={t('🌙 Respirar 4-7-8 para dormir (3 min)')} className="btn btn--ghost btn--sm" />

      <div className="measure-form" style={{ marginTop: 12 }}>
        <label className="measure-form__field">
          <span>{t('Acordei em')}</span>
          <input type="date" className="input input--sm" value={date} max={today} onChange={e => e.target.value && pickDate(e.target.value)} />
        </label>
        <label className="measure-form__field">
          <span>{t('Dormi às')}</span>
          <input type="time" className="input input--sm" value={bed} onChange={e => e.target.value && setBed(e.target.value)} />
        </label>
        <label className="measure-form__field">
          <span>{t('Acordei às')}</span>
          <input type="time" className="input input--sm" value={wake} onChange={e => e.target.value && setWake(e.target.value)} />
        </label>
      </div>

      <p className="dash-card__subtitle" aria-live="polite">
        {duration === null ? t('Informe a hora de dormir e a de acordar.') : t('Total dormido: {h}', { h: fmtSleep(duration) })}
      </p>

      <div className="measure-chips" role="group" aria-label={t('Como foi a noite')}>
        {SLEEP_QUALITY.map(q => (
          <button
            key={q.value} type="button" aria-pressed={quality === q.value}
            className={quality === q.value ? 'recap__btn recap__btn--active' : 'recap__btn'}
            onClick={() => setQuality(quality === q.value ? 0 : q.value)}
          >{q.emoji} {q.label}</button>
        ))}
      </div>

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button type="button" className="btn btn--primary btn--sm" disabled={saving} onClick={handleSave}>
          {saving ? t('Salvando…') : t('Salvar sono')}
        </button>
        {hasDate && (
          <button type="button" className="btn btn--ghost btn--sm" disabled={saving} onClick={handleDelete}>{t('Apagar registro')}</button>
        )}
      </div>

      {summary.nights > 0 && (
        <div
          role="img" aria-label={t('Horas dormidas nas últimas 14 noites')}
          style={{ position: 'relative', display: 'flex', alignItems: 'flex-end', gap: 3, height: 96, marginTop: 14 }}
        >
          <div
            title={t('Meta: {h}', { h: fmtSleep(goal) })}
            style={{ position: 'absolute', left: 0, right: 0, bottom: `calc(${goalPct}% * 0.82 + 14px)`, borderTop: '1px dashed var(--text-muted)', opacity: 0.5, pointerEvents: 'none' }}
          />
          {series.map(p => (
            <div key={p.date} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'flex-end', height: '100%', gap: 4 }}>
              <div
                title={`${fmtDate(p.date)}: ${p.minutes == null ? '—' : fmtSleep(p.minutes)}`}
                style={{
                  width: '100%', height: p.minutes == null ? 3 : `${Math.max(4, (p.minutes / maxMin) * 82)}%`,
                  background: p.minutes == null ? 'var(--border)' : p.minutes >= goal ? 'var(--primary)' : 'var(--warning, var(--primary))',
                  borderRadius: 3, opacity: p.minutes == null ? 0.6 : 0.9,
                }}
              />
              <span className="stat-card__label" style={{ textTransform: 'none', fontSize: 9 }}>{p.date.slice(8)}</span>
            </div>
          ))}
        </div>
      )}

      <div className="measure-chips" role="group" aria-label={t('Meta de sono')} style={{ marginTop: 12 }}>
        <span className="dash-card__subtitle" style={{ alignSelf: 'center' }}>{t('Meta por noite:')}</span>
        {GOALS.map(g => (
          <button
            key={g} type="button" aria-pressed={goal === g}
            className={goal === g ? 'recap__btn recap__btn--active' : 'recap__btn'}
            onClick={() => changeGoal(g)}
          >{fmtSleep(g)}</button>
        ))}
        {!GOALS.includes(goal) && goal !== DEFAULT_GOAL_MIN && <span className="dash-card__subtitle">{fmtSleep(goal)}</span>}
      </div>

      <div className="measure-chips" role="group" aria-label={t('Lembrete de descanso')} style={{ marginTop: 12 }}>
        <button
          type="button" aria-pressed={prefs.remind}
          className={prefs.remind ? 'recap__btn recap__btn--active' : 'recap__btn'}
          onClick={() => updatePrefs({ remind: !prefs.remind, bedAt: bed })}
        >{prefs.remind ? t('🔔 Lembrete de descanso ligado') : t('🔔 Lembrar de descansar')}</button>
        {prefs.remind && (
          <span className="dash-card__subtitle" style={{ alignSelf: 'center' }}>
            {t('Aviso às {time}, 30 min antes de dormir ({bed}).', { time: windDownTime(prefs.bedAt), bed: prefs.bedAt })}
          </span>
        )}
      </div>
      {prefs.remind && localStorage.getItem('reminders_enabled') !== 'true' && (
        <p className="dash-card__subtitle">{t('Para receber o lembrete no horário, ative os lembretes em Perfil.')}</p>
      )}
    </div>
  );
}
