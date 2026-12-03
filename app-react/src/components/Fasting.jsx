import { useEffect, useMemo, useState } from 'react';
import { useToast } from '../context/useToast';
import CollapsibleCard from './CollapsibleCard';
import { fmtDate } from '../lib/utils';
import {
  PROTOCOLS, MIN_TARGET_H, MAX_TARGET_H, isValidTarget, readProtocol, saveProtocol, fetchFasts, startFast, endFast,
  updateFast, deleteFast, validateStart, progress, fmtHM, phaseText, summarizeFasts, cacheActiveFast, toLocalInput, fromLocalInput,
} from '../lib/fasting';
import { t, locale } from '../lib/i18n';

const DAY = 86400000;
const clock = ms => new Date(ms).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
const dayLabel = ms => fmtDate(toLocalInput(ms).slice(0, 10));

// Jejum intermitente (aba Nutrição): cronômetro com meta em horas, ajuste do
// horário de início, aviso quando a meta chega e resumo dos últimos 30 dias.
// O app só mede o tempo: não indica jejum nem substitui orientação profissional.
export default function Fasting({ userId }) {
  const toast = useToast();
  const [fasts, setFasts] = useState(null);
  const [now, setNow] = useState(Date.now());
  const [target, setTarget] = useState(readProtocol);
  const [custom, setCustom] = useState('');
  const [editStart, setEditStart] = useState(null); // null | valor do datetime-local
  const [busy, setBusy] = useState(false);
  const [showHistory, setShowHistory] = useState(false);

  useEffect(() => {
    let active = true;
    fetchFasts(userId, Date.now() - 60 * DAY)
      .then(list => { if (active) { setFasts(list); cacheActiveFast(list.find(f => !f.end) || null); } })
      .catch(err => { console.error('fetchFasts:', err); if (active) setFasts([]); });
    return () => { active = false; };
  }, [userId]);

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(id);
  }, []);

  const active = useMemo(() => (fasts || []).find(f => !f.end) || null, [fasts]);
  const summary = useMemo(() => summarizeFasts(fasts || [], now, 30), [fasts, now]);
  const finished = useMemo(() => (fasts || []).filter(f => f.end), [fasts]);

  async function reload() {
    const list = await fetchFasts(userId, Date.now() - 60 * DAY);
    setFasts(list);
    cacheActiveFast(list.find(f => !f.end) || null);
    return list;
  }

  async function run(fn, errorMsg) {
    setBusy(true);
    try { await fn(); } catch (err) { console.error('fasting:', err); toast(errorMsg); } finally { setBusy(false); }
  }

  function pickTarget(h) {
    setTarget(h);
    setCustom('');
    saveProtocol(h);
  }

  function applyCustom(value) {
    setCustom(value);
    const n = Number(value);
    if (isValidTarget(n)) { setTarget(n); saveProtocol(n); }
  }

  const handleStart = () => run(async () => {
    if (!isValidTarget(target)) { toast(t('A meta deve ficar entre {min} e {max} horas', { min: MIN_TARGET_H, max: MAX_TARGET_H })); return; }
    await startFast(userId, target);
    await reload();
    toast(t('⏱️ Jejum iniciado: meta de {h} horas', { h: target }));
  }, t('❌ Não foi possível iniciar o jejum.'));

  const handleEnd = () => run(async () => {
    const p = progress(active, Date.now());
    await endFast(userId, active.id);
    await reload();
    toast(p.reached ? t('🎉 Jejum de {d} concluído, meta batida!', { d: fmtHM(p.elapsedMs) }) : t('Jejum encerrado com {d}', { d: fmtHM(p.elapsedMs) }));
  }, t('❌ Não foi possível encerrar o jejum.'));

  const handleSaveStart = () => run(async () => {
    const ms = fromLocalInput(editStart);
    const v = validateStart(ms);
    if (!v.ok) { toast(v.error); return; }
    await updateFast(userId, active.id, { start: ms });
    await reload();
    setEditStart(null);
    toast(t('Horário de início atualizado'));
  }, t('❌ Não foi possível atualizar.'));

  const handleDiscard = id => {
    if (!window.confirm(t('Apagar este jejum do histórico?'))) return;
    return run(async () => { await deleteFast(userId, id); await reload(); toast(t('Jejum apagado')); }, t('❌ Não foi possível apagar.'));
  };

  if (!fasts) return null;
  const p = active ? progress(active, now) : null;

  // Fechado para não empurrar o registro do dia; com jejum em andamento já abre
  // (é o que a notificação de meta batida vem mostrar).
  return (
    <CollapsibleCard
      title={t('⏱️ Jejum intermitente')} defaultOpen={!!active}
      summary={active ? t('Em andamento: {d}', { d: fmtHM(p.elapsedMs) }) : t('Meta de {h} h · toque para abrir', { h: target })}
    >

      {active ? (
        <>
          <div style={{ textAlign: 'center', margin: '4px 0 10px' }}>
            <div style={{ fontSize: 'var(--fs-xxl, 32px)', fontWeight: 800 }}>{fmtHM(p.elapsedMs)}</div>
            <div className="dash-card__subtitle">
              {p.reached
                ? t('Meta de {h} h batida às {time}', { h: active.target, time: clock(p.goalAt) })
                : t('Meta de {h} h · faltam {left} (termina às {time})', { h: active.target, left: fmtHM(p.remainingMs), time: clock(p.goalAt) })}
            </div>
          </div>
          <div
            role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={p.pct} aria-label={t('Progresso do jejum')}
            style={{ height: 10, borderRadius: 6, background: 'var(--border)', overflow: 'hidden' }}
          >
            <div style={{ width: `${p.pct}%`, height: '100%', background: 'var(--primary)', transition: 'width .4s' }} />
          </div>
          <p className="recap__delta" style={{ marginTop: 10 }}>{phaseText(p.elapsedMs, p.reached)}</p>
          <p className="dash-card__subtitle">{t('Começou {day} às {time}', { day: dayLabel(active.start), time: clock(active.start) })}</p>

          {editStart === null ? (
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
              <button type="button" className="btn btn--primary btn--sm" disabled={busy} onClick={handleEnd}>{t('Terminar jejum')}</button>
              <button type="button" className="btn btn--ghost btn--sm" disabled={busy} onClick={() => setEditStart(toLocalInput(active.start))}>{t('Ajustar início')}</button>
              <button type="button" className="btn btn--ghost btn--sm" disabled={busy} onClick={() => handleDiscard(active.id)}>{t('Descartar')}</button>
            </div>
          ) : (
            <div style={{ marginTop: 8 }}>
              <label className="measure-form__field">
                <span>{t('Comecei em')}</span>
                <input
                  type="datetime-local" className="input input--sm" value={editStart} max={toLocalInput(Date.now())}
                  onChange={e => setEditStart(e.target.value)}
                />
              </label>
              <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                <button type="button" className="btn btn--primary btn--sm" disabled={busy} onClick={handleSaveStart}>{t('Salvar')}</button>
                <button type="button" className="btn btn--ghost btn--sm" disabled={busy} onClick={() => setEditStart(null)}>{t('Cancelar')}</button>
              </div>
            </div>
          )}
        </>
      ) : (
        <>
          <p className="dash-card__subtitle">{t('Escolha a meta (horas de jejum : horas para comer) e comece quando fizer a última refeição.')}</p>
          <div className="measure-chips" role="group" aria-label={t('Meta do jejum')}>
            {PROTOCOLS.map(pr => (
              <button
                key={pr.hours} type="button" aria-pressed={target === pr.hours && !custom}
                className={target === pr.hours && !custom ? 'recap__btn recap__btn--active' : 'recap__btn'}
                onClick={() => pickTarget(pr.hours)}
              >{pr.label}</button>
            ))}
            <input
              type="text" inputMode="numeric" className="input input--sm" style={{ width: '7.5rem' }}
              placeholder={t('Outra (h)')} aria-label={t('Outra meta em horas')} value={custom} onChange={e => applyCustom(e.target.value)}
            />
          </div>
          <button type="button" className="btn btn--primary btn--sm" disabled={busy} onClick={handleStart}>{t('Começar jejum agora')}</button>
        </>
      )}

      {summary.count > 0 && (
        <div className="dash-stats-grid" style={{ marginTop: 14 }}>
          <div className="stat-card">
            <span className="stat-card__value">{summary.count}</span>
            <span className="stat-card__label">{t('Jejuns (30 dias)')}</span>
          </div>
          <div className="stat-card">
            <span className="stat-card__value">{summary.rate}%</span>
            <span className="stat-card__label">{t('Meta batida')}</span>
          </div>
          <div className="stat-card">
            <span className="stat-card__value">{fmtHM(summary.avgMs)}</span>
            <span className="stat-card__label">{t('Duração média')}</span>
          </div>
        </div>
      )}

      {finished.length > 0 && (
        <>
          <button type="button" className="btn btn--ghost btn--sm" style={{ marginTop: 8 }} onClick={() => setShowHistory(v => !v)}>
            {showHistory ? t('Ocultar histórico') : t('Ver histórico')}
          </button>
          {showHistory && (
            <ul style={{ listStyle: 'none', padding: 0, margin: '8px 0 0' }}>
              {finished.slice(0, 10).map(f => {
                const fp = progress(f);
                return (
                  <li key={f.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '5px 0' }}>
                    <span style={{ flex: 1 }}>
                      {fp.reached ? '✅' : '⏹️'} {fmtHM(fp.elapsedMs)}
                      <span className="dash-card__subtitle"> · {t('meta {h} h', { h: f.target })} · {dayLabel(f.start)}</span>
                    </span>
                    <button type="button" className="btn btn--ghost btn--sm" disabled={busy} onClick={() => handleDiscard(f.id)}>{t('Apagar')}</button>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}

      <p className="dash-card__subtitle" style={{ marginTop: 10 }}>
        {t('O app só mede o tempo. Jejum não é indicado para todos (gestantes, diabéticos, quem tem histórico de transtorno alimentar ou usa medicamentos): converse com um profissional de saúde.')}
      </p>
    </CollapsibleCard>
  );
}
