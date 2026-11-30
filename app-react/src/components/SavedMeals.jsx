import { useState } from 'react';
import { buildSavedMeal, removeSavedMeal, mealTotals, MAX_SAVED_MEALS, NAME_MAX } from '../lib/savedMeals';
import { t, locale } from '../lib/i18n';

const fmt = n => Math.round(n).toLocaleString(locale);

// "Minhas refeições": combos que se registram de uma vez, e o botão para
// guardar o que já está no diário da refeição escolhida como um novo combo.
// saved/onChange: a lista da conta (a página grava); entries: o diário de hoje.
export default function SavedMeals({ saved, entries, meal, mealName, onAdd, onChange }) {
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [manage, setManage] = useState(false);
  const mine = entries.filter(e => e.meal === meal);
  if (!saved.length && !mine.length) return null;

  function handleSave() {
    const r = buildSavedMeal(name, mine, saved);
    if (r.error) {
      setError({
        name: t('Dê um nome à refeição.'), empty: t('Registre alguma coisa nesta refeição primeiro.'),
        limit: t('Limite de {n} refeições salvas atingido.', { n: MAX_SAVED_MEALS }), duplicate: t('Você já tem uma refeição com esse nome.'),
      }[r.error]);
      return;
    }
    onChange([...saved, r.meal]);
    setName(''); setError(''); setNaming(false);
  }

  return (
    <div className="saved-meals">
      {saved.length > 0 && (
        <>
          <p className="dash-card__subtitle">{t('⭐ Minhas refeições')}</p>
          <div className="water-actions">
            {saved.map(m => {
              const total = mealTotals(m.items);
              return (
                <span key={m.id} className="saved-meals__chip">
                  <button type="button" className="btn btn--ghost btn--sm" onClick={() => onAdd(m.items, m.name)}>
                    {m.name} · {fmt(total.kcal)} kcal · {fmt(total.g)} g {t('prot')}
                  </button>
                  {manage && (
                    <button type="button" className="quick-foods__del" aria-label={t('Apagar a refeição "{name}"', { name: m.name })} onClick={() => onChange(removeSavedMeal(saved, m.id))}>×</button>
                  )}
                </span>
              );
            })}
          </div>
        </>
      )}
      <div className="nutri-day-tools">
        {mine.length > 0 && (
          <button type="button" className="link-btn" onClick={() => setNaming(v => !v)} aria-expanded={naming}>
            {naming ? t('Cancelar') : t('💾 Salvar o {meal} de hoje como minha refeição', { meal: mealName.toLowerCase() })}
          </button>
        )}
        {saved.length > 0 && (
          <button type="button" className="link-btn" onClick={() => setManage(v => !v)}>{manage ? t('Concluir') : t('Gerenciar minhas refeições')}</button>
        )}
      </div>
      {naming && (
        <div className="saved-meals__form">
          <input
            className="input input--sm" maxLength={NAME_MAX} value={name} placeholder={t('Nome (ex.: Meu café)')} aria-label={t('Nome da refeição')}
            onChange={e => { setName(e.target.value); setError(''); }}
          />
          <button type="button" className="btn btn--primary btn--sm" onClick={handleSave}>{t('Salvar')}</button>
          {error && <p className="custom-food__save" role="alert">{error}</p>}
        </div>
      )}
    </div>
  );
}
