import { useState } from 'react';
import { sendInviteOptout } from '../lib/trainerImport';
import { t } from '../lib/i18n';
import Wordmark from './Wordmark';

// Tela cheia aberta pelo link de descadastro do e-mail de convite de personal
// (?convite-descadastro=<código>, ver lib/trainerImport.js). Funciona sem login e
// só age depois que a pessoa escolhe: abrir o link (ou um antivírus de e-mail
// visitando) não descadastra sozinho. Reaproveita as classes da splash (.boot).
export default function InviteOptoutScreen({ token, onClose }) {
  const [state, setState] = useState('ask'); // ask | working | done | error
  const [reason, setReason] = useState('optout');

  async function choose(next) {
    setReason(next);
    setState('working');
    const ok = typeof navigator !== 'undefined' && navigator.onLine === false ? false : await sendInviteOptout(token, next);
    setState(ok ? 'done' : 'error');
  }

  return (
    <div className="boot maintenance" role="status">
      <img src={`${import.meta.env.BASE_URL}icon-192.webp`} alt="" />
      <div className="boot__name"><Wordmark /></div>
      {state === 'ask' && (
        <>
          <h1 className="maintenance__title">{t('Convites de personal pelo EAFIT')}</h1>
          <p className="maintenance__text">{t('Escolha uma opção para não receber mais convites de personais por este e-mail.')}</p>
          <button className="btn btn--primary btn--full" type="button" onClick={() => choose('optout')}>{t('Não quero receber')}</button>
          <button className="btn btn--outline btn--full" type="button" onClick={() => choose('unknown')}>{t('Não conheço este personal')}</button>
          <button className="btn btn--ghost" type="button" onClick={onClose}>{t('Continuar para o app')}</button>
        </>
      )}
      {state === 'working' && <p className="maintenance__text">{t('Registrando o seu pedido…')}</p>}
      {state === 'done' && (
        <>
          <h1 className="maintenance__title">{t('Pronto, você não vai mais receber esses convites')}</h1>
          <p className="maintenance__text">
            {reason === 'unknown'
              ? t('Obrigado por avisar. O personal não consegue mais convidar este e-mail e vamos considerar o seu aviso.')
              : t('Nenhum personal consegue mais convidar este e-mail pelo EAFIT.')}
          </p>
        </>
      )}
      {state === 'error' && (
        <>
          <h1 className="maintenance__title">{t('Não foi possível registrar agora')}</h1>
          <p className="maintenance__text">{t('O link pode estar incompleto ou a conexão falhou. Confira a internet e abra o link do e-mail de novo.')}</p>
          <button className="btn btn--outline" type="button" onClick={() => setState('ask')}>{t('Tentar de novo')}</button>
        </>
      )}
      {(state === 'done' || state === 'error') && (
        <button className="btn btn--primary" type="button" onClick={onClose}>{t('Continuar para o app')}</button>
      )}
    </div>
  );
}
