import { useEffect, useMemo, useState } from 'react';
import { todayDate } from '../data/treinoData';
import { useToast } from '../context/useToast';
import { addDays } from '../lib/pause';
import {
  SUPP_KINDS, SUPP_PRESETS, MAX_ITEMS, cleanSupplement, fetchSupplements, createSupplement, updateSupplement,
  deleteSupplement, fetchSupplementLogs, setSupplementTaken, dosesForDay, adherence, nextDose, cacheSupplements,
} from '../lib/supplements';
import WeeklyInjection from './WeeklyInjection';
import { t } from '../lib/i18n';

const EMPTY_FORM = { name: '', dose: '', kind: 'suplemento', times: '' };
const nowHHMM = () => { const d = new Date(); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };

// Suplementos e medicamentos (aba Nutrição): lista do dia com um toque para marcar
// o que já tomou, adesão dos últimos 7 dias e cadastro. O app só lembra e registra:
// não indica dose nem o que tomar. Dado de saúde, privado da pessoa.
export default function Supplements({ userId }) {
  const toast = useToast();
  const today = todayDate();
  const [items, setItems] = useState(null);
  const [logs, setLogs] = useState([]);
  const [editing, setEditing] = useState(null); // null | 'new' | id
  const [form, setForm] = useState(EMPTY_FORM);
  const [busy, setBusy] = useState(false);
  const [showAll, setShowAll] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.all([fetchSupplements(userId), fetchSupplementLogs(userId, addDays(today, -7))])
      .then(([i, l]) => { if (active) { setItems(i); setLogs(l); cacheSupplements(i); } })
      .catch(err => { console.error('supplements:', err); if (active) setItems([]); });
    return () => { active = false; };
  }, [userId, today]);

  const doses = useMemo(() => dosesForDay(items || [], logs, today), [items, logs, today]);
  const week = useMemo(() => adherence(items || [], logs, today, nowHHMM(), 7), [items, logs, today]);
  const next = useMemo(() => nextDose(doses, nowHHMM()), [doses]);

  function updateItems(list) {
    setItems(list);
    cacheSupplements(list);
  }

  async function toggleDose(d) {
    const optimistic = !d.taken;
    const key = { supplement_id: d.item.id, log_date: today, slot: d.slot };
    setLogs(prev => (optimistic ? [...prev, key] : prev.filter(l => !(l.supplement_id === key.supplement_id && l.log_date === key.log_date && l.slot === key.slot))));
    try {
      await setSupplementTaken(userId, d.item.id, today, d.slot, optimistic);
    } catch (err) {
      console.error('setSupplementTaken:', err);
      setLogs(await fetchSupplementLogs(userId, addDays(today, -7)).catch(() => logs));
      toast(t('❌ Não foi possível salvar. Tente de novo.'));
    }
  }

  function startNew(preset) {
    setEditing('new');
    setForm(preset ? { name: preset.name, dose: '', kind: preset.kind, times: preset.times.join(', ') } : EMPTY_FORM);
  }

  function startEdit(item) {
    setEditing(item.id);
    setForm({ name: item.name, dose: item.dose, kind: item.kind, times: item.times.join(', ') });
  }

  async function handleSave() {
    const r = cleanSupplement(form);
    if (!r.ok) { toast(r.error); return; }
    setBusy(true);
    try {
      if (editing === 'new') {
        if ((items || []).length >= MAX_ITEMS) { toast(t('Limite de {n} itens atingido', { n: MAX_ITEMS })); return; }
        const created = await createSupplement(userId, r.value);
        updateItems([...(items || []), created]);
        toast(t('💊 Item adicionado'));
      } else {
        await updateSupplement(userId, editing, r.value);
        updateItems(items.map(i => (i.id === editing ? { ...i, ...r.value, dose: r.value.dose || '' } : i)));
        toast(t('Item atualizado'));
      }
      setEditing(null);
    } catch (err) {
      console.error('saveSupplement:', err);
      toast(t('❌ Não foi possível salvar o item.'));
    } finally {
      setBusy(false);
    }
  }

  async function handlePause(item) {
    setBusy(true);
    try {
      await updateSupplement(userId, item.id, { active: !item.active });
      updateItems(items.map(i => (i.id === item.id ? { ...i, active: !i.active } : i)));
    } catch (err) {
      console.error('pauseSupplement:', err);
      toast(t('❌ Não foi possível atualizar.'));
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(item) {
    if (!window.confirm(t('Apagar "{name}" e todo o histórico dele?', { name: item.name }))) return;
    setBusy(true);
    try {
      await deleteSupplement(userId, item.id);
      updateItems(items.filter(i => i.id !== item.id));
      setLogs(prev => prev.filter(l => l.supplement_id !== item.id));
      setEditing(null);
      toast(t('Item apagado'));
    } catch (err) {
      console.error('deleteSupplement:', err);
      toast(t('❌ Não foi possível apagar.'));
    } finally {
      setBusy(false);
    }
  }

  if (!items) return null;
  const takenCount = doses.filter(d => d.taken).length;
  const kindEmoji = k => SUPP_KINDS.find(x => x.key === k)?.emoji || '💊';

  return (
    <div className="dash-card">
      <div className="dash-card__title">{t('💊 Suplementos e medicamentos')}</div>

      {doses.length > 0 ? (
        <>
          <p className="dash-card__subtitle">
            {takenCount === doses.length
              ? t('Tudo certo por hoje: {n} de {total} doses tomadas.', { n: takenCount, total: doses.length })
              : next
                ? t('{n} de {total} doses tomadas. Próxima: {name} às {time}.', { n: takenCount, total: doses.length, name: next.item.name, time: next.slot })
                : t('{n} de {total} doses tomadas.', { n: takenCount, total: doses.length })}
          </p>
          <ul className="supp-list" style={{ listStyle: 'none', padding: 0, margin: '8px 0' }}>
            {doses.map(d => (
              <li key={`${d.item.id}-${d.slot}`} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '6px 0' }}>
                <button
                  type="button" role="checkbox" aria-checked={d.taken}
                  aria-label={t('Marcar {name} das {time} como tomado', { name: d.item.name, time: d.slot })}
                  className={d.taken ? 'recap__btn recap__btn--active' : 'recap__btn'}
                  style={{ minWidth: 44, minHeight: 36 }}
                  onClick={() => toggleDose(d)}
                >{d.taken ? '✓' : d.slot}</button>
                <span style={{ flex: 1, opacity: d.taken ? 0.6 : 1 }}>
                  {kindEmoji(d.item.kind)} {d.item.name}
                  {d.item.dose ? <span className="dash-card__subtitle"> · {d.item.dose}</span> : null}
                  {d.taken ? null : <span className="dash-card__subtitle"> · {d.slot}</span>}
                </span>
              </li>
            ))}
          </ul>
          {week.pct !== null && (
            <p className="recap__delta">{t('Adesão nos últimos 7 dias: {pct}% ({done} de {expected} doses).', { pct: week.pct, done: week.done, expected: week.expected })}</p>
          )}
        </>
      ) : (
        <p className="dash-empty">
          {(items || []).some(i => i.active)
            ? t('Nenhuma dose marcada para hoje.')
            : t('Cadastre o que você toma e receba um lembrete no horário. O app só lembra e registra: não indica dose nem substitui orientação médica.')}
        </p>
      )}

      {editing === null && (
        <>
          <div className="measure-chips" role="group" aria-label={t('Adicionar rápido')}>
            {SUPP_PRESETS.map(p => (
              <button key={p.name} type="button" className="recap__btn" onClick={() => startNew(p)}>+ {p.name}</button>
            ))}
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn--primary btn--sm" onClick={() => startNew(null)}>{t('Adicionar item')}</button>
            {items.length > 0 && (
              <button type="button" className="btn btn--ghost btn--sm" onClick={() => setShowAll(v => !v)}>
                {showAll ? t('Ocultar meus itens') : t('Meus itens ({n})', { n: items.length })}
              </button>
            )}
          </div>
        </>
      )}

      {editing !== null && (
        <div style={{ marginTop: 10 }}>
          <div className="measure-form">
            <label className="measure-form__field">
              <span>{t('Nome')}</span>
              <input type="text" className="input input--sm" maxLength={80} value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} />
            </label>
            <label className="measure-form__field">
              <span>{t('Dose (opcional)')}</span>
              <input type="text" className="input input--sm" maxLength={60} placeholder="5 g" value={form.dose} onChange={e => setForm(f => ({ ...f, dose: e.target.value }))} />
            </label>
            <label className="measure-form__field">
              <span>{t('Horários')}</span>
              <input type="text" className="input input--sm" placeholder="08:00, 20:00" value={form.times} onChange={e => setForm(f => ({ ...f, times: e.target.value }))} />
            </label>
          </div>
          <div className="measure-chips" role="group" aria-label={t('Tipo')}>
            {SUPP_KINDS.map(k => (
              <button
                key={k.key} type="button" aria-pressed={form.kind === k.key}
                className={form.kind === k.key ? 'recap__btn recap__btn--active' : 'recap__btn'}
                onClick={() => setForm(f => ({ ...f, kind: k.key }))}
              >{k.emoji} {k.label}</button>
            ))}
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn--primary btn--sm" disabled={busy} onClick={handleSave}>{busy ? t('Salvando…') : t('Salvar')}</button>
            <button type="button" className="btn btn--ghost btn--sm" disabled={busy} onClick={() => setEditing(null)}>{t('Cancelar')}</button>
            {editing !== 'new' && (
              <button type="button" className="btn btn--ghost btn--sm" disabled={busy} onClick={() => handleDelete(items.find(i => i.id === editing))}>{t('Apagar')}</button>
            )}
          </div>
        </div>
      )}

      {showAll && editing === null && (
        <ul style={{ listStyle: 'none', padding: 0, margin: '10px 0 0' }}>
          {items.map(i => (
            <li key={i.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 0', opacity: i.active ? 1 : 0.6 }}>
              <span style={{ flex: 1 }}>
                {kindEmoji(i.kind)} {i.name}{i.dose ? ` · ${i.dose}` : ''}
                <span className="dash-card__subtitle"> · {i.times.join(', ')}{i.active ? '' : ` · ${t('pausado')}`}</span>
              </span>
              <button type="button" className="btn btn--ghost btn--sm" disabled={busy} onClick={() => startEdit(i)}>{t('Editar')}</button>
              <button type="button" className="btn btn--ghost btn--sm" disabled={busy} onClick={() => handlePause(i)}>{i.active ? t('Pausar') : t('Retomar')}</button>
            </li>
          ))}
        </ul>
      )}

      <WeeklyInjection userId={userId} />

      {localStorage.getItem('reminders_enabled') !== 'true' ? (
        <p className="dash-card__subtitle" style={{ marginTop: 8 }}>{t('Para receber o lembrete no horário, ative os lembretes em Perfil.')}</p>
      ) : null}
    </div>
  );
}
