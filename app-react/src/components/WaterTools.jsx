import { useState } from 'react';
import { BEVERAGES, cleanAmountMl, AMOUNT_LIMITS, REMINDER_HOURS, TRAINING_WATER_BONUS_ML } from '../lib/waterPlus';
import { parseLocalDate } from '../lib/utils';
import { t, locale } from '../lib/i18n';

// Volume livre (e a garrafa própria) com a bebida escolhida.
export function WaterCustomAdd({ bottleMl, onAdd, onSaveBottle }) {
  const [amount, setAmount] = useState('');
  const [bev, setBev] = useState('agua');
  const [error, setError] = useState('');

  function parsed() {
    const r = cleanAmountMl(amount);
    if (r.error) { setError(t('Informe de {min} a {max} ml.', AMOUNT_LIMITS)); return null; }
    setError('');
    return r.value;
  }
  function handleAdd(e) {
    e.preventDefault();
    const ml = parsed();
    if (ml == null) return;
    onAdd(ml, bev);
    setAmount('');
  }
  function handleBottle() {
    const ml = parsed();
    if (ml != null) onSaveBottle(ml);
  }

  return (
    <form className="water-tools water-custom" onSubmit={handleAdd} noValidate>
      <div className="water-tools__row">
        <input
          className="input input--sm" type="number" inputMode="numeric" min={AMOUNT_LIMITS.min} max={AMOUNT_LIMITS.max}
          value={amount} onChange={e => setAmount(e.target.value)} placeholder={t('Outro valor (ml)')} aria-label={t('Quantidade em ml')}
        />
        <select className="input input--sm" value={bev} onChange={e => setBev(e.target.value)} aria-label={t('Bebida')}>
          {BEVERAGES.map(b => <option key={b.key} value={b.key}>{b.icon} {b.label()}</option>)}
        </select>
        <button type="submit" className="btn btn--primary btn--sm">{t('Adicionar')}</button>
      </div>
      <div className="water-tools__row">
        <button type="button" className="link-btn" onClick={handleBottle}>
          {bottleMl ? t('Trocar minha garrafa ({ml} ml) pelo valor acima', { ml: bottleMl }) : t('🧴 Salvar o valor como minha garrafa')}
        </button>
      </div>
      {error && <p className="profile-field__hint m-0" role="alert">{error}</p>}
    </form>
  );
}

// Esqueceu de marcar a água de um dia: define o total de um dos últimos 13 dias.
export function WaterPastDay({ days, onSave }) {
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState(days[0]?.date || '');
  const [amount, setAmount] = useState('');
  const [error, setError] = useState('');
  const current = days.find(d => d.date === date)?.ml || 0;

  const label = d => parseLocalDate(d).toLocaleDateString(locale, { weekday: 'short', day: '2-digit', month: 'short' });

  async function handleSave(e) {
    e.preventDefault();
    const r = amount === '0' ? { value: 0 } : cleanAmountMl(amount);
    if (r.error) { setError(t('Informe de {min} a {max} ml (ou 0 para zerar).', AMOUNT_LIMITS)); return; }
    setError('');
    await onSave(date, r.value);
    setAmount('');
  }

  if (!open) {
    return <button type="button" className="link-btn water-past__open" onClick={() => setOpen(true)}>{t('📅 Registrar a água de um dia anterior')}</button>;
  }
  return (
    <form className="water-tools water-past" onSubmit={handleSave} noValidate>
      <div className="water-tools__row">
        <select className="input input--sm" value={date} onChange={e => setDate(e.target.value)} aria-label={t('Dia')}>
          {days.map(d => <option key={d.date} value={d.date}>{label(d.date)}</option>)}
        </select>
        <input
          className="input input--sm" type="number" inputMode="numeric" min={0} max={AMOUNT_LIMITS.max * 3}
          value={amount} onChange={e => setAmount(e.target.value)} placeholder={t('Total do dia (ml)')} aria-label={t('Total do dia em ml')}
        />
        <button type="submit" className="btn btn--primary btn--sm">{t('Salvar')}</button>
      </div>
      <p className="profile-field__hint m-0">{t('Agora: {ml} ml. O valor digitado substitui o total daquele dia.', { ml: current })}</p>
      {error && <p className="profile-field__hint m-0" role="alert">{error}</p>}
    </form>
  );
}

const hourLabel = h => `${String(h).padStart(2, '0')}h`;
const HOURS = Array.from({ length: REMINDER_HOURS.max - REMINDER_HOURS.min + 1 }, (_, i) => REMINDER_HOURS.min + i);

// Meta com treino e lembretes: janela de horário e "só se estiver atrás do ritmo".
export function WaterSettings({ prefs, onSave }) {
  const set = fields => onSave(fields);
  const hourValue = v => (v == null ? '' : String(v));
  const fromTo = (key, value) => set({ [key]: value === '' ? null : Number(value) });

  return (
    <details className="water-settings">
      <summary>{t('⚙️ Ajustes da hidratação')}</summary>
      <label className="trainer-consent">
        <input type="checkbox" checked={prefs.trainingBonus} onChange={e => set({ waterTrainingBonus: e.target.checked })} />
        <span>
          <strong>{t('Mais {ml} ml na meta nos dias de treino', { ml: TRAINING_WATER_BONUS_ML })}</strong>
          <br />{t('Quando você finaliza um treino, a meta do dia sobe. Só vale no dia.')}
        </span>
      </label>
      <div className="water-tools__row">
        <label>{t('Lembrar a partir das')}
          <select className="input input--sm" value={hourValue(prefs.from)} onChange={e => fromTo('waterFrom', e.target.value)}>
            <option value="">{t('Qualquer horário')}</option>
            {HOURS.map(h => <option key={h} value={h}>{hourLabel(h)}</option>)}
          </select>
        </label>
        <label>{t('até as')}
          <select className="input input--sm" value={hourValue(prefs.to)} onChange={e => fromTo('waterTo', e.target.value)}>
            <option value="">{t('Qualquer horário')}</option>
            {HOURS.map(h => <option key={h} value={h}>{hourLabel(h)}</option>)}
          </select>
        </label>
      </div>
      <label className="trainer-consent">
        <input type="checkbox" checked={prefs.onlyBehind} onChange={e => set({ waterOnlyBehind: e.target.checked })} />
        <span>
          <strong>{t('Só avisar se eu estiver atrás do ritmo')}</strong>
          <br />{t('Sem aviso quando você já bebeu o que era esperado até aquela hora. No app Android, só a janela de horário vale.')}
        </span>
      </label>
    </details>
  );
}
