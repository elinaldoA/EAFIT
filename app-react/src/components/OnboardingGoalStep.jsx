import { t, nDias } from '../lib/i18n';
import { GOAL_LABEL, goalWeeks } from '../modules/corrida/program';
import { formatSteps, DEFAULT_STEP_GOAL } from '../modules/caminhada/walks';
import { goalChoices, suggestedRunDays, STEP_GOAL_CHOICES } from '../lib/onboardingGoals';

// Passo opcional "Seu objetivo" do cadastro de Corrida e Caminhada: nada é
// obrigatório (quem pula começa do mesmo jeito e ajusta depois no app).
export default function OnboardingGoalStep({ esporte, nivel, runGoal, setRunGoal, days, setDays, stepGoal, setStepGoal }) {
  const run = esporte === 'corrida';
  const suggested = run ? suggestedRunDays(nivel) : null;
  const chosen = runGoal && goalChoices(nivel).includes(runGoal) ? runGoal : '';
  return (
    <>
      <p className="onb-why">{t('Tudo aqui é opcional: pule e defina depois no app, se preferir.')}</p>
      {run && (
        <div className="profile-field">
          <span className="profile-field__label" id="onbRunGoalLabel">{t('Objetivo')}</span>
          <div className="run-chips" role="group" aria-labelledby="onbRunGoalLabel">
            {goalChoices(nivel).map(g => (
              <button key={g} type="button" aria-pressed={chosen === g} className={`run-chip${chosen === g ? ' run-chip--on' : ''}`} onClick={() => setRunGoal(chosen === g ? '' : g)}>{GOAL_LABEL[g]}</button>
            ))}
          </div>
          {chosen && (
            <span className="profile-field__hint">
              {chosen === 'livre' ? t('Sem prazo: semanas leves e constantes, para correr pela saúde.') : t('{v1} semanas, começando nesta segunda-feira.', { v1: goalWeeks(chosen, nivel) })}
            </span>
          )}
        </div>
      )}
      <div className="profile-field">
        <label className="profile-field__label" htmlFor="onbDiasObj">{run ? t('Dias de corrida por semana') : t('Dias de caminhada por semana')}</label>
        <select id="onbDiasObj" className="input" value={days} onChange={e => setDays(e.target.value)}>
          <option value="">{suggested ? t('Sugerido pelo seu nível ({n} dias)', { n: suggested }) : t('Sugerido pelo app')}</option>
          {[1, 2, 3, 4, 5, 6, 7].map(n => <option key={n} value={String(n)}>{nDias(n)}</option>)}
        </select>
      </div>
      {!run && (
        <div className="profile-field">
          <label className="profile-field__label" htmlFor="onbStepGoal">{t('Meta diária de passos')}</label>
          <select id="onbStepGoal" className="input" value={stepGoal} onChange={e => setStepGoal(e.target.value)}>
            <option value="">{t('Padrão ({n} passos)', { n: formatSteps(DEFAULT_STEP_GOAL) })}</option>
            {STEP_GOAL_CHOICES.filter(n => n !== DEFAULT_STEP_GOAL).map(n => <option key={n} value={String(n)}>{t('{n} passos', { n: formatSteps(n) })}</option>)}
          </select>
          <span className="profile-field__hint">{t('Fica guardada neste aparelho e dá para mudar no Perfil.')}</span>
        </div>
      )}
    </>
  );
}
