import { useEffect, useMemo, useState } from 'react';
import { todayDate } from '../data/treinoData';
import { useToast } from '../context/useToast';
import { fmtDate } from '../lib/utils';
import {
  MARKERS, GROUPS, markerByKey, fmtValue, refStatus, refText, latestByMarker, cleanExamForm,
  fetchExams, saveExams, deleteExam,
} from '../lib/exams';
import { t, decimal } from '../lib/i18n';

const STATUS_LABEL = { ok: () => t('dentro da referência usual'), high: () => t('acima da referência usual'), low: () => t('abaixo da referência usual') };

// Exames e composição corporal (Dashboard → Corpo): a pessoa digita o que veio do laudo ou da
// bioimpedância e acompanha a evolução. Não diagnostica. Dado privado do usuário.
export default function HealthExams({ userId }) {
  const toast = useToast();
  const today = todayDate();
  const [rows, setRows] = useState(null);
  const [group, setGroup] = useState('composicao');
  const [date, setDate] = useState(today);
  const [values, setValues] = useState({});
  const [saving, setSaving] = useState(false);
  const [open, setOpen] = useState(null); // marcador com histórico aberto

  useEffect(() => {
    let active = true;
    fetchExams(userId)
      .then(r => { if (active) setRows(r); })
      .catch(err => { console.error('fetchExams:', err); if (active) setRows([]); });
    return () => { active = false; };
  }, [userId]);

  const latest = useMemo(() => latestByMarker(rows || []), [rows]);
  const fields = MARKERS.filter(m => m.group === group);

  async function handleSave() {
    const res = cleanExamForm({ date, values, today });
    if (!res.ok) { toast(res.error); return; }
    setSaving(true);
    try {
      await saveExams(userId, res.value.date, res.value.items);
      setRows(await fetchExams(userId));
      setValues({});
      toast(t('🩺 Valores salvos'));
    } catch (err) {
      console.error('saveExams:', err);
      toast(t('❌ Não foi possível salvar os valores.'));
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(row) {
    if (!window.confirm(t('Apagar o valor de {date}?', { date: fmtDate(row.date) }))) return;
    try {
      await deleteExam(userId, row.id);
      setRows(await fetchExams(userId));
      toast(t('Valor apagado'));
    } catch (err) {
      console.error('deleteExam:', err);
      toast(t('❌ Não foi possível apagar.'));
    }
  }

  if (!rows) return null;
  const history = open ? rows.filter(r => r.marker === open) : [];

  return (
    <div className="dash-card">
      <div className="dash-card__title">{t('🩺 Exames e composição corporal')}</div>
      <p className="dash-card__subtitle">{t('Digite os valores do laudo ou da bioimpedância para ver a evolução. O app não faz diagnóstico: a faixa de referência é só uma pista, vale a do seu laboratório. Converse com seu médico sobre os resultados.')}</p>

      {latest.length > 0 && (
        <div style={{ display: 'grid', gap: 6, marginTop: 8 }}>
          {latest.map(l => {
            const status = refStatus(l.marker, l.value);
            return (
              <button
                key={l.marker} type="button" className="stat-card" aria-expanded={open === l.marker}
                style={{ textAlign: 'left', cursor: 'pointer' }}
                onClick={() => setOpen(open === l.marker ? null : l.marker)}
              >
                <span className="stat-card__label" style={{ textTransform: 'none' }}>
                  {markerByKey(l.marker).label} · {fmtDate(l.date)}
                </span>
                <span className="stat-card__value">
                  {fmtValue(l.marker, l.value)}
                  {l.diff !== null && l.diff !== 0 && (
                    <small style={{ marginLeft: 8, opacity: 0.8 }}>{l.diff > 0 ? '+' : ''}{decimal(l.diff)}</small>
                  )}
                </span>
                {status && (
                  <span className="stat-card__label" style={{ textTransform: 'none' }}>
                    {STATUS_LABEL[status]()} ({refText(l.marker)})
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}

      {open && (
        <div style={{ marginTop: 8 }}>
          <div className="dash-card__subtitle">{t('Histórico: {name}', { name: markerByKey(open).label })}</div>
          {history.map(r => (
            <div key={r.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, padding: '4px 0' }}>
              <span>{fmtDate(r.date)}: <strong>{fmtValue(r.marker, r.value)}</strong></span>
              <button type="button" className="btn btn--ghost btn--sm" onClick={() => handleDelete(r)}>{t('Apagar')}</button>
            </div>
          ))}
        </div>
      )}

      <div className="measure-chips" role="group" aria-label={t('Tipo de valor')} style={{ marginTop: 12 }}>
        {GROUPS.map(g => (
          <button
            key={g.key} type="button" aria-pressed={group === g.key}
            className={group === g.key ? 'recap__btn recap__btn--active' : 'recap__btn'}
            onClick={() => setGroup(g.key)}
          >{g.label}</button>
        ))}
      </div>

      <div className="measure-form" style={{ marginTop: 8 }}>
        <label className="measure-form__field">
          <span>{t('Data do exame')}</span>
          <input type="date" className="input input--sm" value={date} max={today} onChange={e => e.target.value && setDate(e.target.value)} />
        </label>
        {fields.map(f => (
          <label key={f.key} className="measure-form__field">
            <span>{f.label}{f.unit ? ` (${f.unit})` : ''}</span>
            <input
              type="text" inputMode="decimal" className="input input--sm" value={values[f.key] || ''}
              onChange={e => setValues(v => ({ ...v, [f.key]: e.target.value }))}
            />
          </label>
        ))}
      </div>

      <button type="button" className="btn btn--primary btn--sm" disabled={saving} onClick={handleSave}>
        {saving ? t('Salvando…') : t('Salvar valores')}
      </button>
    </div>
  );
}
