import { createPortal } from 'react-dom';
import { getModalRoot } from '../lib/modalRoot';
import { t } from '../lib/i18n';

// Aparece uma vez, logo depois do cadastro, no lugar do tour: leva direto ao treino.
export default function FirstWorkoutWelcome({ isToday, onStart, onLater }) {
  return createPortal(
    <div className="rating-modal" role="dialog" aria-modal="true" aria-labelledby="welcome-title">
      <div className="rating-modal__backdrop" />
      <div className="rating-modal__panel">
        <div className="rating-modal__header">
          <h3 className="rating-modal__title" id="welcome-title">{t('🏋️ Seu plano está pronto')}</h3>
        </div>
        <p className="app-rating__text">
          {t('O app mostra um exercício por vez. Faça a série, marque e siga o cronômetro de descanso.')}
        </p>
        <div className="quick__actions">
          <button type="button" className="btn btn--ghost btn--sm" onClick={onLater}>{t('Agora não')}</button>
          <button type="button" className="btn btn--primary btn--sm" onClick={onStart}>
            {isToday ? t('Começar o treino de hoje') : t('Começar meu primeiro treino')}
          </button>
        </div>
      </div>
    </div>,
    getModalRoot()
  );
}
