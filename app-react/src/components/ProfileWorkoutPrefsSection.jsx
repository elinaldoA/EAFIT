import { t } from '../lib/i18n';
import IconText from './IconText';
import TrainingLimitsFields from './TrainingLimitsFields';

// Preferências de treino (cartão "Meu treino"): meta, nível e onde treina. São
// o que o treino automático usa, junto com o peso e a altura do "Meu corpo".
export default function ProfileWorkoutPrefsSection({
  meta, setMeta, nivel, setNivel, local, setLocal, temBarra, setTemBarra,
  diasSemana, setDiasSemana, limitacoes, setLimitacoes,
  onSave, regenerating, onRegeneratePlan,
}) {
  return (
    <>
      <div className="profile-field">
        <label className="profile-field__label" htmlFor="profileMeta">{t('Meta principal')}</label>
        <select id="profileMeta" className="input input--sm" value={meta} onChange={e => setMeta(e.target.value)}>
          <option value="massa">{t('Ganho de massa')}</option>
          <option value="forca">{t('Aumento de força')}</option>
          <option value="emagrecer">{t('Emagrecimento')}</option>
          <option value="definicao">{t('Definição muscular')}</option>
          <option value="saude">{t('Saúde e bem-estar')}</option>
          <option value="resistencia">{t('Resistência / Condicionamento')}</option>
        </select>
      </div>
      <div className="profile-field">
        <label className="profile-field__label" htmlFor="profileNivel">{t('Nível de experiência')}</label>
        <select id="profileNivel" className="input input--sm" value={nivel} onChange={e => setNivel(e.target.value)}>
          <option value="iniciante">{t('Iniciante')}</option>
          <option value="intermediario">{t('Intermediário')}</option>
          <option value="avancado">{t('Avançado')}</option>
        </select>
      </div>
      <div className="profile-field">
        <label className="profile-field__label" htmlFor="profileLocal">{t('Onde você treina')}</label>
        <select id="profileLocal" className="input input--sm" value={local} onChange={e => setLocal(e.target.value)}>
          <option value="academia">{t('Academia')}</option>
          <option value="condominio">{t('Academia do condomínio')}</option>
          <option value="casa">{t('Em casa')}</option>
        </select>
      </div>
      <TrainingLimitsFields
        idPrefix="profile" inputClass="input input--sm"
        local={local} temBarra={temBarra} setTemBarra={setTemBarra}
        diasSemana={diasSemana} setDiasSemana={setDiasSemana} limitacoes={limitacoes} setLimitacoes={setLimitacoes}
      />
      <button className="btn btn--primary btn--full" onClick={onSave}>{t('Salvar treino')}</button>
      <button className="btn btn--outline btn--full" disabled={regenerating} onClick={onRegeneratePlan}>
        <IconText>{regenerating ? t('Gerando novo treino…') : t('🔄 Gerar novo treino')}</IconText>
      </button>
      <p className="profile-field__hint">{t('O treino novo também usa o peso e a altura de "Meu corpo".')}</p>
    </>
  );
}
