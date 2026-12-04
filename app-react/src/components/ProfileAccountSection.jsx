import { useState } from 'react';
import { version as APP_VERSION } from '../../package.json';
import CollapsibleCard from './CollapsibleCard';
import IconText from './IconText';
import { isGoogleOnly } from '../lib/googleAuth';

import { t, locale } from '../lib/i18n';
const DELETE_CONFIRM_WORD = t('EXCLUIR');

export default function ProfileAccountSection({
  user,
  newEmail, setNewEmail, onUpdateEmail,
  newPassword, setNewPassword, onUpdatePassword,
  onDeleteAccount, onLogoutEverywhere, onPause,
}) {
  const googleOnly = isGoogleOnly(user);
  const since = user?.created_at ? new Date(user.created_at) : null;
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [logoutAsk, setLogoutAsk] = useState(false);

  function handleConfirmDelete() {
    if (deleteConfirmText.trim().toUpperCase() !== DELETE_CONFIRM_WORD) return;
    onDeleteAccount();
    setDeleteOpen(false);
    setDeleteConfirmText('');
  }

  return (
    <>
      <CollapsibleCard icon="🔐" title={t('E-mail e senha')} summary={user?.email}>
            {since && (
              <p className="profile-field__hint">
                {t('Membro desde {v1}', { v1: since.toLocaleDateString(locale, { month: 'long', year: 'numeric' }) })}
              </p>
            )}
            {googleOnly ? (
              <p className="profile-field__hint">
                {t('Você entra com o Google, então o e-mail da conta é o do Google e não é trocado por aqui.')}
              </p>
            ) : (
              <div className="profile-field">
                <label className="profile-field__label" htmlFor="newEmail">{t('Novo e-mail')}</label>
                <input
                  type="email" id="newEmail" className="input input--sm" placeholder={user?.email}
                  value={newEmail} onChange={e => setNewEmail(e.target.value)}
                />
                <button className="btn btn--outline btn--sm" onClick={onUpdateEmail}>{t('Atualizar e-mail')}</button>
              </div>
            )}
            <div className="profile-field">
              <label className="profile-field__label" htmlFor="newPassword">
                {googleOnly ? t('Criar senha (opcional)') : t('Nova senha')}
              </label>
              {googleOnly && (
                <p className="profile-field__hint">
                  {t('Você entra com o Google. Se quiser, crie uma senha para também entrar com e-mail e senha.')}
                </p>
              )}
              <input
                type="password" id="newPassword" className="input input--sm" placeholder={t('Mínimo 8 caracteres')}
                autoComplete="new-password"
                value={newPassword} onChange={e => setNewPassword(e.target.value)}
              />
              <button className="btn btn--outline btn--sm" onClick={onUpdatePassword}>
                {googleOnly ? t('Criar senha') : t('Atualizar senha')}
              </button>
            </div>
      </CollapsibleCard>

      {onLogoutEverywhere && (!logoutAsk ? (
        <button type="button" className="link-btn" onClick={() => setLogoutAsk(true)}><IconText>{t('🔒 Sair de todos os aparelhos')}</IconText></button>
      ) : (
        <div className="profile-field">
          <p className="profile-field__hint m-0">{t('Encerra a sessão neste e em todos os outros aparelhos onde você entrou. Para voltar, é preciso entrar de novo em cada um.')}</p>
          <div style={{ display: 'flex', gap: '8px' }}>
            <button type="button" className="btn btn--primary btn--sm" onClick={onLogoutEverywhere}>{t('Sair de todos')}</button>
            <button type="button" className="btn btn--outline btn--sm" onClick={() => setLogoutAsk(false)}>{t('Cancelar')}</button>
          </div>
        </div>
      ))}

      {!deleteOpen ? (
        <button
          type="button" className="link-btn link-btn--danger"
          onClick={() => setDeleteOpen(true)}
        >{t('Excluir minha conta')}</button>
      ) : (
        <div className="profile-field">
          {onPause && (
            <div className="delete-pause">
              <p className="profile-field__hint m-0">{t('Só precisa de um tempo? Em vez de excluir, pause: você não recebe lembretes de treino, a sequência não quebra e seus dados ficam guardados.')}</p>
              <div className="pause-options">
                {[30, 60].map(days => (
                  <button
                    key={days} type="button" className="btn btn--primary btn--sm"
                    onClick={() => { onPause(days); setDeleteOpen(false); setDeleteConfirmText(''); }}
                  ><IconText>{t('⏸ Pausar {days} dias', { days })}</IconText></button>
                ))}
              </div>
            </div>
          )}
          <label className="profile-field__label" htmlFor="deleteConfirm">
            {t('Isso apaga seus treinos e dados salvos e encerra a sessão — não pode ser desfeito. Digite')} <strong>{DELETE_CONFIRM_WORD}</strong> {t('para confirmar.')}
          </label>
          <input
            type="text" id="deleteConfirm" className="input input--sm"
            value={deleteConfirmText} onChange={e => setDeleteConfirmText(e.target.value)}
            placeholder={DELETE_CONFIRM_WORD} autoComplete="off"
          />
          <div style={{ display: 'flex', gap: '8px' }}>
            <button
              type="button" className="btn btn--danger btn--sm"
              disabled={deleteConfirmText.trim().toUpperCase() !== DELETE_CONFIRM_WORD}
              onClick={handleConfirmDelete}
            >{t('Excluir permanentemente')}</button>
            <button
              type="button" className="btn btn--outline btn--sm"
              onClick={() => { setDeleteOpen(false); setDeleteConfirmText(''); }}
            >{t('Cancelar')}</button>
          </div>
        </div>
      )}

      <p className="app-version">{t('EAFIT v{APP_VERSION}', { APP_VERSION })}</p>
    </>
  );
}
