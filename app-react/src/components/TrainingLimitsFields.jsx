import { t } from '../lib/i18n';
import { LIMITACOES } from '../data/planPersonalization';

// Barra em casa, dias por semana e limitações: usados no cadastro e em "Meu treino".
export default function TrainingLimitsFields({ idPrefix, inputClass = 'input', diasSemana = '', setDiasSemana, limitacoes = [], setLimitacoes, local, temBarra = false, setTemBarra }) {
  const label = { joelho: t('Joelho'), ombro: t('Ombro'), lombar: t('Lombar') };
  const toggle = (l, on) => setLimitacoes(on ? [...limitacoes, l] : limitacoes.filter(x => x !== l));
  return (
    <>
      {local === 'casa' && (
        <div className="profile-field">
          <label className="profile-field profile-field--row">
            <span className="profile-field__label">{t('Tenho barra fixa em casa')}</span>
            <input type="checkbox" checked={temBarra} onChange={e => setTemBarra(e.target.checked)} />
          </label>
          <span className="profile-field__hint">{t('Sem barra, o treino não usa barra fixa, paralelas nem remada invertida. A puxada com elástico precisa de um ponto alto e firme para prender o elástico.')}</span>
        </div>
      )}
      <div className="profile-field">
        <label className="profile-field__label" htmlFor={`${idPrefix}Dias`}>{t('Dias de treino por semana')}</label>
        <select id={`${idPrefix}Dias`} className={inputClass} value={diasSemana} onChange={e => setDiasSemana(e.target.value)}>
          <option value="">{t('Sugerido pelo app')}</option>
          {['2', '3', '4', '5'].map(n => <option key={n} value={n}>{t('{n} dias', { n })}</option>)}
        </select>
      </div>
      <fieldset className="profile-field">
        <legend className="profile-field__label">{t('Alguma dor ou limitação?')}</legend>
        {LIMITACOES.map(l => (
          <label key={l} className="profile-field profile-field--row">
            <span>{label[l]}</span>
            <input type="checkbox" checked={limitacoes.includes(l)} onChange={e => toggle(l, e.target.checked)} />
          </label>
        ))}
        <span className="profile-field__hint">{t('O treino evita os movimentos que mais exigem a região. Não substitui a orientação de um profissional de saúde.')}</span>
      </fieldset>
    </>
  );
}
