import { t, decimal, locale } from '../lib/i18n';
import { heightToCm, BODY_FIELD_IDS, BODY_LIMITS } from '../lib/profileValidation';
import { invalidProps } from '../lib/fieldErrors';
import FieldError from './FieldError';

const ID = BODY_FIELD_IDS;

export default function ProfileBodySection({
  sexo, setSexo, idade, setIdade, peso, setPeso, altura, setAltura,
  pesoAlvo, setPesoAlvo,
  progress, imc, onSave, regenerating, showTraining = true,
  imcInvite = false, onAcceptImcInvite, onDismissImcInvite,
  errors = {}, onFieldChange = () => {},
}) {
  // showTraining false (módulo sem plano de musculação): sem convite de treino novo.
  // errors: { campo: mensagem } da última tentativa de salvar; mexer no campo
  // avisa o Perfil (onFieldChange) para apagar o erro dele.
  const change = (field, set) => e => { set(e.target.value); onFieldChange(field); };
  return (
    <>
      <div className="profile-section__fields">
        <div className="profile-field">
          <label className="profile-field__label" htmlFor="profileSexo">{t('Sexo biológico')}</label>
          <select id={ID.sexo} className="input input--sm" value={sexo} {...invalidProps(ID.sexo, errors.sexo)} onChange={change('sexo', setSexo)}>
            <option value="" disabled>{t('Selecione')}</option>
            <option value="M">{t('Masculino')}</option>
            <option value="F">{t('Feminino')}</option>
          </select>
          <FieldError id={ID.sexo} message={errors.sexo} />
        </div>
        <div className="profile-field">
          <label className="profile-field__label" htmlFor="profileIdade">{t('Idade')}</label>
          <input
            type="number" id={ID.idade} inputMode="numeric" className="input input--sm" placeholder={t('Ex: 28')}
            min={BODY_LIMITS.idade[0]} max={BODY_LIMITS.idade[1]} value={idade} {...invalidProps(ID.idade, errors.idade)} onChange={change('idade', setIdade)}
          />
          <FieldError id={ID.idade} message={errors.idade} />
        </div>
      </div>
      <div className="profile-section__fields">
        <div className="profile-field">
          <label className="profile-field__label" htmlFor="profilePeso">{t('Peso (kg)')}</label>
          <input
            type="number" id={ID.peso} inputMode="decimal" className="input input--sm" placeholder={t('Ex: 85')}
            min={BODY_LIMITS.peso[0]} max={BODY_LIMITS.peso[1]} step="0.1" value={peso} {...invalidProps(ID.peso, errors.peso)} onChange={change('peso', setPeso)}
          />
          <FieldError id={ID.peso} message={errors.peso} />
        </div>
        <div className="profile-field">
          <label className="profile-field__label" htmlFor="profileAltura">{t('Altura (cm)')}</label>
          <input
            type="number" id={ID.altura} inputMode="numeric" className="input input--sm" placeholder={t('Ex: 178')}
            min={BODY_LIMITS.altura[0]} max={BODY_LIMITS.altura[1]} value={altura} {...invalidProps(ID.altura, errors.altura)} onChange={change('altura', setAltura)}
            onBlur={e => setAltura(heightToCm(e.target.value))}
          />
          <FieldError id={ID.altura} message={errors.altura} />
        </div>
      </div>
      <div className="profile-field">
        <label className="profile-field__label" htmlFor="profilePesoAlvo">{t('Peso alvo (kg)')}</label>
        <input
          type="number" id={ID.pesoAlvo} inputMode="decimal" className="input input--sm" placeholder={t('Ex: 80')}
          min={BODY_LIMITS.peso[0]} max={BODY_LIMITS.peso[1]} step="0.1" value={pesoAlvo} {...invalidProps(ID.pesoAlvo, errors.pesoAlvo)} onChange={change('pesoAlvo', setPesoAlvo)}
        />
        <FieldError id={ID.pesoAlvo} message={errors.pesoAlvo} />
      </div>
      {progress && (
        <div className="progress-card">
          <div className="progress-card__row">
            <span className="progress-card__label">{progress.msg}</span>
          </div>
          {!progress.done && (
            <div className="progress-card__bar">
              <div className="progress-card__fill" style={{ width: `${progress.pct}%` }} />
            </div>
          )}
          {progress.projection && (
            <p className="progress-card__projection">
              {t('Mantendo o ritmo ({kgPerWeek} kg/semana), você chega lá por volta de {date}', {
                kgPerWeek: decimal(progress.projection.kgPerWeek),
                date: progress.projection.date.toLocaleDateString(locale, { day: '2-digit', month: 'short', year: 'numeric' }),
              })}
            </p>
          )}
        </div>
      )}
      {imc && (
        <div className="imc-card">
          <span className="imc-card__label">{t('IMC')}</span>
          <span className="imc-card__value">{decimal(imc.value)}</span>
          <span className="imc-card__class">{imc.cls}</span>
        </div>
      )}
      <button className="btn btn--primary btn--full" onClick={onSave}>{t('Salvar medidas')}</button>
      {showTraining && imcInvite && (
        <div className="imc-invite" role="status">
          <p className="imc-invite__text">
            <strong>{imc ? t('Seu IMC mudou de faixa ({cls}).', { cls: imc.cls }) : t('Seu IMC mudou de faixa.')}</strong>{' '}
            {t('O treino atual foi montado para a faixa anterior. Quer um treino novo com esses dados? O atual continua salvo em "Editar treino".')}
          </p>
          <div className="imc-invite__actions">
            <button type="button" className="btn btn--primary btn--sm" disabled={regenerating} onClick={onAcceptImcInvite}>{t('Gerar treino novo')}</button>
            <button type="button" className="link-btn" disabled={regenerating} onClick={onDismissImcInvite}>{t('Agora não')}</button>
          </div>
        </div>
      )}
    </>
  );
}
