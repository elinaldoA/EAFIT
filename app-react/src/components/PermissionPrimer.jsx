import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { getModalRoot } from '../lib/modalRoot';
import { useBackToClose } from '../hooks/useBackToClose';
import { isNative } from '../lib/native';
import { t } from '../lib/i18n';

// Por que o app precisa de cada permissão e o que acontece sem ela.
const INFO = {
  location: {
    icon: '📍',
    title: () => t('Localização (GPS)'),
    why: () => t('Para medir a distância e o ritmo e desenhar o trajeto da atividade, até com a tela apagada.'),
    deny: () => t('o trajeto não é gravado e você informa a distância no fim.'),
  },
  activity: {
    icon: '🚶',
    title: () => t('Atividade física'),
    why: () => t('Para contar os seus passos na caminhada com o sensor do aparelho.'),
    deny: () => t('os passos não são contados pelo sensor.'),
  },
};

// Explicação antes do pedido de permissão do sistema (ver lib/permissionPrimer.js).
// items: [{ kind, mode: 'ask' | 'settings' }]. Com algo a pedir ('ask') mostra só isso;
// só com permissão bloqueada ('settings') orienta a abrir as configurações do aparelho.
// onContinue(mode): pedir ao sistema ou abrir as configurações; onSkip: "Agora não".
export default function PermissionPrimer({ items, onContinue, onSkip }) {
  const askItems = items.filter(it => it.mode === 'ask');
  const settings = askItems.length === 0;
  const shown = settings ? items : askItems;
  const primaryRef = useRef(null);

  // Foco no botão principal ao abrir (leitor de tela e teclado); ao fechar, volta ao que estava.
  useEffect(() => {
    const before = document.activeElement;
    primaryRef.current?.focus();
    return () => { if (before && before.isConnected) before.focus?.(); };
  }, []);
  // Voltar do Android e Esc contam como "Agora não".
  useBackToClose(onSkip);

  return createPortal(
    <div className="rating-modal perm-primer" role="dialog" aria-modal="true" aria-labelledby="perm-primer-title" aria-describedby="perm-primer-intro">
      <div className="rating-modal__backdrop" onClick={onSkip} />
      <div className="rating-modal__panel perm-primer__panel">
        <h3 className="rating-modal__title" id="perm-primer-title">
          {settings ? t('Permissão bloqueada') : t('Antes de começar')}
        </h3>
        <p className="app-rating__text" id="perm-primer-intro">
          {settings
            ? t('Você negou esta permissão antes, e o aparelho não pergunta de novo. Para liberar, abra as configurações do EAFIT, toque em Permissões e ative:')
            : t('Em seguida o aparelho vai pedir a sua autorização. Veja para que o EAFIT usa:')}
        </p>
        <ul className="perm-primer__list">
          {shown.map(({ kind }) => (
            <li key={kind} className="perm-primer__item">
              <span className="perm-primer__icon" aria-hidden="true">{INFO[kind].icon}</span>
              <div>
                <strong>{INFO[kind].title()}</strong>
                <p>{INFO[kind].why()}</p>
                <p className="perm-primer__deny"><strong>{t('Se negar:')}</strong> {INFO[kind].deny()}</p>
              </div>
            </li>
          ))}
        </ul>
        <p className="perm-primer__note">
          {isNative()
            ? t('Você pode mudar isso depois nas configurações do aparelho.')
            : t('Você pode mudar isso depois nas configurações do navegador.')}
        </p>
        <div className="perm-primer__actions">
          <button ref={primaryRef} type="button" className="btn btn--primary btn--full" onClick={() => onContinue(settings ? 'settings' : 'ask')}>
            {settings ? t('Abrir configurações') : t('Entendi, continuar')}
          </button>
          <button type="button" className="btn btn--ghost btn--full" onClick={onSkip}>{t('Agora não')}</button>
        </div>
      </div>
    </div>,
    getModalRoot()
  );
}
