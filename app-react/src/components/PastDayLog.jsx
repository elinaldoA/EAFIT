import { useEffect, useState } from 'react';
import { MEALS } from '../lib/nutritionEntries';
import { loadPastDay, addToPastDay, removeFromPastDay, pastDates } from '../lib/pastDay';
import { parseLocalDate } from '../lib/utils';
import FoodSearch from './FoodSearch';
import FreeTextMeal from './FreeTextMeal';
import MealLog from './MealLog';
import { t, locale } from '../lib/i18n';

const MEAL_NAME = {
  cafe: () => t('Café da manhã'), almoco: () => t('Almoço'), lanche: () => t('Lanche'),
  jantar: () => t('Jantar'), ceia: () => t('Ceia'), outro: () => t('Outros'),
};

const dayLabel = date => parseLocalDate(date).toLocaleDateString(locale, { weekday: 'short', day: '2-digit', month: '2-digit' });

// "Registrar um dia anterior": o diário por refeição de ontem (ou até 30 dias
// atrás), com a mesma busca e o mesmo texto livre de hoje. Os totais do dia
// acompanham (lib/pastDay.js). onChanged(date, totals) deixa a tela atualizar o histórico.
export default function PastDayLog({ user, today, foods, catalog, onChanged, toast }) {
  const [open, setOpen] = useState(false);
  const dates = pastDates(today);
  const [date, setDate] = useState(dates[0]);
  const [meal, setMeal] = useState('almoco');
  const [day, setDay] = useState(null); // { entries, totals } do dia escolhido
  const [searchOpen, setSearchOpen] = useState(false);
  const [textOpen, setTextOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open || !user) return undefined;
    let alive = true;
    setDay(null);
    loadPastDay(user.id, date).then(d => { if (alive) setDay(d); });
    return () => { alive = false; };
  }, [open, date, user]);

  async function handleAdd(list) {
    const items = Array.isArray(list) ? list : [list];
    if (!day || busy || !items.length) return;
    setBusy(true);
    try {
      const next = await addToPastDay(user.id, date, items, meal, day.totals);
      setDay(next);
      onChanged?.(date, next.totals);
      toast(t('{meal} de {dia} registrado', { meal: MEAL_NAME[meal](), dia: dayLabel(date) }));
    } catch (err) {
      console.error('addToPastDay:', err);
      toast(t('⚠️ Não foi possível registrar'));
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(entry) {
    if (!day || busy) return;
    setBusy(true);
    try {
      const next = await removeFromPastDay(user.id, date, entry, day.totals);
      setDay(next);
      onChanged?.(date, next.totals);
      toast(t('"{name}" removido', { name: entry.label }));
    } catch (err) {
      console.error('removeFromPastDay:', err);
      toast(t('⚠️ Não foi possível remover'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="past-day">
      <button type="button" className="link-btn" onClick={() => setOpen(o => !o)} aria-expanded={open}>
        {open ? t('Fechar') : t('📅 Registrar um dia anterior')}
      </button>
      {open && (
        <div className="past-day__body">
          <div className="water-actions meal-pick">
            <label>
              {t('Dia')}
              <select value={date} onChange={e => { setDate(e.target.value); setSearchOpen(false); setTextOpen(false); }}>
                {dates.map(d => <option key={d} value={d}>{dayLabel(d)}</option>)}
              </select>
            </label>
            <label>
              {t('Refeição')}
              <select value={meal} onChange={e => setMeal(e.target.value)}>
                {MEALS.map(m => <option key={m} value={m}>{MEAL_NAME[m]()}</option>)}
              </select>
            </label>
          </div>
          <div className="water-actions">
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => setSearchOpen(o => !o)} aria-expanded={searchOpen}>
              {searchOpen ? t('Fechar busca') : t('🔎 Buscar alimento')}
            </button>
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => setTextOpen(o => !o)} aria-expanded={textOpen}>
              {textOpen ? t('Fechar texto') : t('✍️ Escrever o que comi')}
            </button>
          </div>
          {textOpen && <FreeTextMeal foods={foods} mealName={MEAL_NAME[meal]()} onAdd={items => { handleAdd(items); setTextOpen(false); }} />}
          {searchOpen && <FoodSearch onAdd={handleAdd} catalog={catalog} />}
          {!day ? <p className="dash-card__subtitle">{t('Carregando o dia…')}</p> : (
            <>
              <MealLog entries={day.entries} rest={null} onDelete={handleDelete} />
              <p className="dash-card__subtitle">
                {t('Total do dia: {kcal} kcal · {g} g de proteína', { kcal: day.totals.kcal.toLocaleString(locale), g: day.totals.protein.toLocaleString(locale) })}
              </p>
            </>
          )}
        </div>
      )}
    </div>
  );
}
