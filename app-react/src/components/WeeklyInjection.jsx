import { useEffect, useMemo, useState } from 'react';
import { todayDate } from '../data/treinoData';
import { useToast } from '../context/useToast';
import { fmtDate, parseLocalDate } from '../lib/utils';
import { fetchWeightLogs } from '../lib/weightLog';
import { normalizeTime } from '../lib/supplements';
import {
  BRANDS, SITES, EFFECTS, WEEKDAYS, brandByKey, siteLabel, effectLabel, fmtDose, nextSite, cleanDose, injectionStatus,
  doseSummary, weightChange, fetchTreatments, createTreatment, updateTreatment, deleteTreatment, fetchDoses, saveDose,
  deleteDose, cacheInjection,
} from '../lib/injections';
import { t, locale, decimal, nDias } from '../lib/i18n';

const weekdayName = d => new Date(2024, 0, 7 + d).toLocaleDateString(locale, { weekday: 'long' });
const dayLabel = dateStr => `${weekdayName(parseLocalDate(dateStr).getDay())}, ${fmtDate(dateStr)}`;

// Injetável semanal (Mounjaro e semelhantes), dentro do card de Suplementos e
// medicamentos: dia e horário da aplicação, registro de cada dose (mg, local,
// efeitos), próxima aplicação, histórico e variação de peso. O app só registra e
// lembra: a dose e a hora de mudar de dose são do médico.
export default function WeeklyInjection({ userId }) {
  const toast = useToast();
  const today = todayDate();
  const [treatment, setTreatment] = useState(undefined); // undefined carregando | null sem tratamento ativo
  const [doses, setDoses] = useState([]);
  const [weights, setWeights] = useState([]);
  const [mode, setMode] = useState(null); // null | 'setup' | 'schedule' | 'dose'
  const [setup, setSetup] = useState({ brand: 'mounjaro', weekday: parseLocalDate(today).getDay(), time: '08:00' });
  const [form, setForm] = useState(null);
  const [busy, setBusy] = useState(false);
  const [showHistory, setShowHistory] = useState(false);

  async function loadAll() {
    const list = await fetchTreatments(userId);
    const active = list.find(x => x.active) || null;
    const d = active ? await fetchDoses(userId, active.id) : [];
    setTreatment(active);
    setDoses(d);
    cacheInjection(active, d);
    return { active, d };
  }

  useEffect(() => {
    let alive = true;
    loadAll().catch(err => { console.error('injections:', err); if (alive) setTreatment(null); });
    fetchWeightLogs(userId).then(w => { if (alive) setWeights(w); }).catch(() => {});
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  const brand = treatment ? brandByKey(treatment.brand) : null;
  const status = useMemo(() => (treatment ? injectionStatus(treatment, doses, today) : null), [treatment, doses, today]);
  const summary = useMemo(() => doseSummary(doses), [doses]);
  const weight = useMemo(() => (treatment ? weightChange(weights, treatment.startedOn) : null), [treatment, weights]);

  async function run(fn, errorMsg) {
    setBusy(true);
    try { await fn(); } catch (err) { console.error('injections:', err); toast(errorMsg); } finally { setBusy(false); }
  }

  const handleCreate = () => run(async () => {
    const time = normalizeTime(setup.time);
    if (!time) { toast(t('Horário inválido. Use algo como 08:00.')); return; }
    await createTreatment(userId, { brand: setup.brand, weekday: setup.weekday, time, startedOn: today });
    await loadAll();
    setMode(null);
    toast(t('💉 Tratamento cadastrado'));
  }, t('❌ Não foi possível cadastrar o tratamento.'));

  const handleSchedule = () => run(async () => {
    const time = normalizeTime(setup.time);
    if (!time) { toast(t('Horário inválido. Use algo como 08:00.')); return; }
    await updateTreatment(userId, treatment.id, { weekday: setup.weekday, time });
    await loadAll();
    setMode(null);
    toast(t('Dia e horário atualizados'));
  }, t('❌ Não foi possível atualizar.'));

  function openDose() {
    const last = doses[0];
    setForm({
      date: today,
      mg: last ? decimal(last.mg) : (brand?.doses[0] ? decimal(brand.doses[0]) : ''),
      site: nextSite(last?.site),
      effects: [],
      note: '',
    });
    setMode('dose');
  }

  const handleDose = () => run(async () => {
    const r = cleanDose({ date: form.date, mg: form.mg, today });
    if (!r.ok) { toast(r.error); return; }
    await saveDose(userId, treatment.id, { ...r.value, site: form.site, effects: form.effects, note: form.note });
    await loadAll();
    setMode(null);
    toast(t('💉 Aplicação registrada: {dose}', { dose: fmtDose(r.value.mg) }));
  }, t('❌ Não foi possível registrar a aplicação.'));

  const handleDeleteDose = dose => {
    if (!window.confirm(t('Apagar a aplicação de {date}?', { date: fmtDate(dose.date) }))) return;
    return run(async () => { await deleteDose(userId, dose.id); await loadAll(); toast(t('Aplicação apagada')); }, t('❌ Não foi possível apagar.'));
  };

  const handleEnd = () => {
    if (!window.confirm(t('Encerrar este tratamento? O histórico fica guardado e o lembrete é desligado.'))) return;
    return run(async () => { await updateTreatment(userId, treatment.id, { active: false }); await loadAll(); toast(t('Tratamento encerrado')); }, t('❌ Não foi possível encerrar.'));
  };

  const handleDeleteAll = () => {
    if (!window.confirm(t('Apagar o tratamento e todas as aplicações registradas?'))) return;
    return run(async () => { await deleteTreatment(userId, treatment.id); await loadAll(); toast(t('Tratamento apagado')); }, t('❌ Não foi possível apagar.'));
  };

  function toggleEffect(key) {
    setForm(f => ({ ...f, effects: f.effects.includes(key) ? f.effects.filter(k => k !== key) : [...f.effects, key] }));
  }

  if (treatment === undefined) return null;

  const setupFields = (withBrand) => (
    <div style={{ marginTop: 8 }}>
      {withBrand && (
        <div className="measure-chips" role="group" aria-label={t('Medicamento')}>
          {BRANDS.map(b => (
            <button
              key={b.key} type="button" aria-pressed={setup.brand === b.key}
              className={setup.brand === b.key ? 'recap__btn recap__btn--active' : 'recap__btn'}
              onClick={() => setSetup(s => ({ ...s, brand: b.key }))}
            >{b.name}</button>
          ))}
        </div>
      )}
      <div className="dash-card__subtitle">{t('Dia da aplicação')}</div>
      <div className="measure-chips" role="group" aria-label={t('Dia da aplicação')}>
        {WEEKDAYS.map(d => (
          <button
            key={d} type="button" aria-pressed={setup.weekday === d}
            className={setup.weekday === d ? 'recap__btn recap__btn--active' : 'recap__btn'}
            onClick={() => setSetup(s => ({ ...s, weekday: d }))}
          >{weekdayName(d).slice(0, 3)}</button>
        ))}
      </div>
      <label className="measure-form__field" style={{ maxWidth: 160 }}>
        <span>{t('Horário do lembrete')}</span>
        <input type="text" inputMode="numeric" className="input input--sm" value={setup.time} onChange={e => setSetup(s => ({ ...s, time: e.target.value }))} />
      </label>
    </div>
  );

  return (
    <div style={{ marginTop: 16, paddingTop: 12, borderTop: '1px solid var(--border)' }}>
      <div className="dash-card__title">{t('💉 Injetável semanal (Mounjaro e similares)')}</div>

      {!treatment && mode !== 'setup' && (
        <p className="dash-card__subtitle">
          {t('Use se você aplica Mounjaro, Ozempic ou Wegovy: registre cada dose, o local e como se sentiu, e receba lembrete no dia da aplicação.')}
        </p>
      )}

      {!treatment && mode === 'setup' && (
        <>
          {setupFields(true)}
          <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
            <button type="button" className="btn btn--primary btn--sm" disabled={busy} onClick={handleCreate}>{busy ? t('Salvando…') : t('Salvar')}</button>
            <button type="button" className="btn btn--ghost btn--sm" disabled={busy} onClick={() => setMode(null)}>{t('Cancelar')}</button>
          </div>
        </>
      )}

      {treatment && (
        <>
          <p className="recap__delta">
            <strong>{brand.name}</strong>{brand.drug ? ` (${brand.drug})` : ''} · {t('toda {day} às {time}', { day: weekdayName(treatment.weekday), time: treatment.time })}
          </p>

          {status.state === 'future' && (
            <p className="dash-card__subtitle">{t('Próxima aplicação: {date} (em {dias}).', { date: dayLabel(status.due), dias: nDias(status.days) })}</p>
          )}
          {status.state === 'today' && <p className="recap__delta"><strong>{t('💉 Dia de aplicar hoje.')}</strong></p>}
          {status.state === 'late' && (
            <p className="recap__delta">
              <strong>{t('Aplicação atrasada há {dias}.', { dias: nDias(status.days) })}</strong>{' '}
              {brand.graceDays
                ? t('Pela bula do {brand}, uma dose esquecida pode ser aplicada em até {g} dias do dia combinado. Confirme com seu médico.', { brand: brand.name, g: brand.graceDays })
                : t('Fale com seu médico sobre como proceder.')}
            </p>
          )}
          {status.state === 'skip' && (
            <p className="recap__delta">
              <strong>{t('Passaram mais de {g} dias do dia combinado.', { g: brand.graceDays })}</strong>{' '}
              {t('Pela bula, a dose esquecida costuma ser pulada e a próxima aplicada no dia habitual. Confirme com seu médico.')}
            </p>
          )}

          <div className="dash-stats-grid">
            <div className="stat-card">
              <span className="stat-card__value">{summary.current == null ? '—' : fmtDose(summary.current)}</span>
              <span className="stat-card__label">{t('Dose atual')}</span>
            </div>
            <div className="stat-card">
              <span className="stat-card__value">{summary.total}</span>
              <span className="stat-card__label">{t('Aplicações')}</span>
            </div>
            <div className="stat-card">
              <span className="stat-card__value">{weight ? `${weight.diff > 0 ? '+' : ''}${decimal(weight.diff)} kg` : '—'}</span>
              <span className="stat-card__label">{t('Peso desde o início')}</span>
            </div>
          </div>
          {summary.current != null && (
            <p className="dash-card__subtitle">
              {t('{n}ª aplicação seguida com {dose} (desde {date}).', { n: summary.sameDose, dose: fmtDose(summary.current), date: fmtDate(summary.since) })}
            </p>
          )}

          {mode === null && (
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
              <button type="button" className="btn btn--primary btn--sm" onClick={openDose}>{t('Registrar aplicação')}</button>
              <button type="button" className="btn btn--ghost btn--sm" onClick={() => { setSetup({ brand: treatment.brand, weekday: treatment.weekday, time: treatment.time }); setMode('schedule'); }}>{t('Mudar dia ou horário')}</button>
              {doses.length > 0 && (
                <button type="button" className="btn btn--ghost btn--sm" onClick={() => setShowHistory(v => !v)}>{showHistory ? t('Ocultar histórico') : t('Ver histórico')}</button>
              )}
            </div>
          )}

          {mode === 'schedule' && (
            <>
              {setupFields(false)}
              <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                <button type="button" className="btn btn--primary btn--sm" disabled={busy} onClick={handleSchedule}>{busy ? t('Salvando…') : t('Salvar')}</button>
                <button type="button" className="btn btn--ghost btn--sm" disabled={busy} onClick={() => setMode(null)}>{t('Cancelar')}</button>
                <button type="button" className="btn btn--ghost btn--sm" disabled={busy} onClick={handleEnd}>{t('Encerrar tratamento')}</button>
                <button type="button" className="btn btn--ghost btn--sm" disabled={busy} onClick={handleDeleteAll}>{t('Apagar tudo')}</button>
              </div>
            </>
          )}

          {mode === 'dose' && form && (
            <div style={{ marginTop: 10 }}>
              <div className="measure-form">
                <label className="measure-form__field">
                  <span>{t('Data')}</span>
                  <input type="date" className="input input--sm" value={form.date} max={today} onChange={e => e.target.value && setForm(f => ({ ...f, date: e.target.value }))} />
                </label>
                <label className="measure-form__field">
                  <span>{t('Dose (mg)')}</span>
                  <input type="text" inputMode="decimal" className="input input--sm" value={form.mg} onChange={e => setForm(f => ({ ...f, mg: e.target.value }))} />
                </label>
              </div>
              {brand.doses.length > 0 && (
                <div className="measure-chips" role="group" aria-label={t('Doses da caneta')}>
                  {brand.doses.map(d => (
                    <button
                      key={d} type="button" aria-pressed={form.mg === decimal(d)}
                      className={form.mg === decimal(d) ? 'recap__btn recap__btn--active' : 'recap__btn'}
                      onClick={() => setForm(f => ({ ...f, mg: decimal(d) }))}
                    >{fmtDose(d)}</button>
                  ))}
                </div>
              )}
              <div className="dash-card__subtitle">{t('Local da aplicação (sugerido: o seguinte do rodízio)')}</div>
              <div className="measure-chips" role="group" aria-label={t('Local da aplicação')}>
                {SITES.map(s => (
                  <button
                    key={s.key} type="button" aria-pressed={form.site === s.key}
                    className={form.site === s.key ? 'recap__btn recap__btn--active' : 'recap__btn'}
                    onClick={() => setForm(f => ({ ...f, site: f.site === s.key ? null : s.key }))}
                  >{s.label}</button>
                ))}
              </div>
              <div className="dash-card__subtitle">{t('Como você se sentiu? (opcional)')}</div>
              <div className="measure-chips" role="group" aria-label={t('Efeitos')}>
                {EFFECTS.map(e => (
                  <button
                    key={e.key} type="button" aria-pressed={form.effects.includes(e.key)}
                    className={form.effects.includes(e.key) ? 'recap__btn recap__btn--active' : 'recap__btn'}
                    onClick={() => toggleEffect(e.key)}
                  >{e.label}</button>
                ))}
              </div>
              <label className="measure-form__field">
                <span>{t('Anotação (opcional)')}</span>
                <input type="text" className="input input--sm" maxLength={200} value={form.note} onChange={e => setForm(f => ({ ...f, note: e.target.value }))} />
              </label>
              <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                <button type="button" className="btn btn--primary btn--sm" disabled={busy} onClick={handleDose}>{busy ? t('Salvando…') : t('Salvar aplicação')}</button>
                <button type="button" className="btn btn--ghost btn--sm" disabled={busy} onClick={() => setMode(null)}>{t('Cancelar')}</button>
              </div>
            </div>
          )}

          {showHistory && mode === null && (
            <ul style={{ listStyle: 'none', padding: 0, margin: '10px 0 0' }}>
              {doses.slice(0, 20).map(d => (
                <li key={d.id} style={{ display: 'flex', alignItems: 'flex-start', gap: 8, padding: '6px 0' }}>
                  <span style={{ flex: 1 }}>
                    💉 {fmtDose(d.mg)} · {fmtDate(d.date)}
                    <span className="dash-card__subtitle">
                      {d.site ? ` · ${siteLabel(d.site)}` : ''}
                      {d.effects.length ? ` · ${d.effects.map(effectLabel).join(', ')}` : ''}
                      {d.note ? ` · ${d.note}` : ''}
                    </span>
                  </span>
                  <button type="button" className="btn btn--ghost btn--sm" disabled={busy} onClick={() => handleDeleteDose(d)}>{t('Apagar')}</button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      <p className="dash-card__subtitle" style={{ marginTop: 10 }}>
        {t('O app só registra e lembra: a dose e a hora de mudar de dose são do seu médico. Dor forte na barriga, vômitos que não passam ou sinais de reação alérgica: procure atendimento médico.')}
      </p>

      {/* Cadastrar fica por último, depois de todos os textos. */}
      {!treatment && mode !== 'setup' && (
        <button type="button" className="btn btn--primary btn--sm" style={{ marginTop: 12 }} onClick={() => setMode('setup')}>{t('Cadastrar meu tratamento')}</button>
      )}
    </div>
  );
}
