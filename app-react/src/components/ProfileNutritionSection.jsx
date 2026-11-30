import { useState } from 'react';
import { cleanGoalOverride, readGoalOverride, GOAL_FIELDS } from '../lib/nutritionGoals';
import { RESTRICTION_KEYS, RESTRICTION_LABEL, readRestrictions } from '../lib/dietRestrictions';
import { friendlyError } from '../lib/friendlyError';
import { t } from '../lib/i18n';

const FIELD_LABEL = { kcal: () => t('Calorias (kcal)'), protein: () => t('Proteína (g)'), carbs: () => t('Carboidratos (g)'), fat: () => t('Gorduras (g)') };

// Metas e preferências de nutrição. Sem `updateProfile` é só leitura (a aba Nutrição
// mostra assim quando faltam dados do corpo); com ele, a pessoa define metas próprias
// no lugar da fórmula e as restrições alimentares.
// goals: as metas valendo (fórmula + próprias); calc: só a fórmula (para o placeholder).
export default function ProfileNutritionSection({ goals, calc = null, user = null, updateProfile = null, toast = () => {} }) {
  const md = user?.user_metadata;
  const saved = readGoalOverride(md);
  const restrictions = readRestrictions(md);
  const [draft, setDraft] = useState(() => Object.fromEntries(GOAL_FIELDS.map(k => [k, saved?.[k] != null ? String(saved[k]) : ''])));
  const [error, setError] = useState('');

  async function handleSaveGoals() {
    const r = cleanGoalOverride(draft);
    if (r.error) { setError(t('Confira o valor de {campo}.', { campo: FIELD_LABEL[r.error]().toLowerCase() })); return; }
    setError('');
    const { error: err } = await updateProfile({ nutritionGoalOverride: r.value });
    toast(err ? `❌ ${friendlyError(err)}` : r.value ? t('✅ Metas salvas') : t('Voltou às metas calculadas'));
  }

  async function handleReset() {
    setDraft(Object.fromEntries(GOAL_FIELDS.map(k => [k, ''])));
    setError('');
    const { error: err } = await updateProfile({ nutritionGoalOverride: null });
    toast(err ? `❌ ${friendlyError(err)}` : t('Voltou às metas calculadas'));
  }

  async function toggleRestriction(key, on) {
    let next = on ? [...restrictions, key] : restrictions.filter(k => k !== key);
    // Vegano já inclui o vegetariano: marcar um tira o outro, para não ficar redundante.
    if (on && key === 'vegano') next = next.filter(k => k !== 'vegetariano');
    if (on && key === 'vegetariano') next = next.filter(k => k !== 'vegano');
    const { error: err } = await updateProfile({ dietRestrictions: next });
    if (err) toast(`❌ ${friendlyError(err)}`);
  }

  const items = goals ? [
    [t('Calorias'), `${goals.kcal} kcal`],
    [t('Proteína'), `${goals.protein} g`],
    [t('Carboidratos'), `${goals.carbs} g`],
    [t('Gorduras'), `${goals.fat} g`],
    [t('Fibras'), t('{g} g ou mais', { g: goals.fiber })],
    [t('Sódio'), t('até {mg} mg', { mg: goals.sodium })],
    [t('Açúcares'), t('até {g} g', { g: goals.sugar })],
    [t('Gordura saturada'), t('até {g} g', { g: goals.satFat })],
  ] : [];

  return (
    <>
      {!goals && (
        <p className="profile-field__hint">{t('Preencha sexo, idade, peso e altura em "Meu corpo" para ver suas metas de nutrição.')}</p>
      )}
      {goals && (
        <>
          <dl className="nutrition-goals">
            {items.map(([label, value]) => (
              <div key={label} className="nutrition-goals__item">
                <dt className="profile-field__label">{label}</dt>
                <dd><strong>{value}</strong></dd>
              </div>
            ))}
          </dl>
          <p className="profile-field__hint">
            {goals.custom
              ? t('Calorias e macros definidos por você; fibras, sódio, açúcares e gordura saturada seguem as calorias. Não substitui orientação de nutricionista.')
              : t('Estimativa por dia (Mifflin-St Jeor), ajustada pela sua meta principal e pelos treinos por semana. Não substitui orientação de nutricionista.')}
          </p>
        </>
      )}

      {updateProfile && (
        <>
          <div className="collapse__divider" />
          <div className="profile-field__label">{t('Minhas metas')}</div>
          <p className="profile-field__hint">{t('Tem as metas do seu nutricionista? Preencha só o que quiser trocar; o que ficar vazio segue o calculado.')}</p>
          <div className="goal-override">
            {GOAL_FIELDS.map(k => (
              <label key={k} className="goal-override__field">
                <span className="profile-field__label">{FIELD_LABEL[k]()}</span>
                <input
                  className="input input--sm" inputMode="numeric" value={draft[k]} aria-label={FIELD_LABEL[k]()}
                  placeholder={calc ? String(calc[k]) : ''}
                  onChange={e => { setDraft(d => ({ ...d, [k]: e.target.value })); setError(''); }}
                />
              </label>
            ))}
          </div>
          {error && <p className="custom-food__save" role="alert">{error}</p>}
          <div className="water-actions">
            <button type="button" className="btn btn--primary btn--sm" onClick={handleSaveGoals}>{t('Salvar metas')}</button>
            {saved && <button type="button" className="btn btn--ghost btn--sm" onClick={handleReset}>{t('Usar as calculadas')}</button>}
          </div>

          <div className="collapse__divider" />
          <div className="profile-field__label">{t('Restrições alimentares')}</div>
          <p className="profile-field__hint">{t('As refeições e alimentos sugeridos deixam de fora o que não cabe. O filtro é pelo nome do alimento: com alergia ou doença celíaca, confira sempre o rótulo.')}</p>
          {RESTRICTION_KEYS.map(k => (
            <div className="profile-field profile-field--row" key={k}>
              <label className="profile-field__label" htmlFor={`restr-${k}`}>{RESTRICTION_LABEL[k]()}</label>
              <input type="checkbox" id={`restr-${k}`} checked={restrictions.includes(k)} onChange={e => toggleRestriction(k, e.target.checked)} />
            </div>
          ))}
        </>
      )}
    </>
  );
}
