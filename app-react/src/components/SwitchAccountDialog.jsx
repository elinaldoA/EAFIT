import { createPortal } from 'react-dom';
import { getModalRoot } from '../lib/modalRoot';
import { useBackToClose } from '../hooks/useBackToClose';
import { t } from '../lib/i18n';

// Um link abriu a sessão de outra conta com uma já aberta: só troca se a pessoa
// confirmar. Fechar ou voltar mantém a conta atual.
export default function SwitchAccountDialog({ email, currentEmail, onAnswer }) {
  useBackToClose(() => onAnswer(false));

  return createPortal(
    <div className="rating-modal rating-modal--top" role="dialog" aria-modal="true" aria-labelledby="switch-title">
      <div className="rating-modal__backdrop" onClick={() => onAnswer(false)} />
      <div className="rating-modal__panel">
        <h3 className="rating-modal__title" id="switch-title">{t('Entrar como {email}?', { email })}</h3>
        <p>{t('Este link abre outra conta e encerra a de {atual} neste aparelho. Se não foi você que pediu o link, continue na conta atual.', { atual: currentEmail })}</p>
        <button type="button" className="btn btn--primary btn--full" autoFocus onClick={() => onAnswer(false)}>{t('Continuar na conta atual')}</button>
        <button type="button" className="btn btn--ghost btn--full" onClick={() => onAnswer(true)}>{t('Entrar como {email}', { email })}</button>
      </div>
    </div>,
    getModalRoot()
  );
}
