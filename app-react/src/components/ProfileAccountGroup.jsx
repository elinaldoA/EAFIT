import { useState } from 'react';
import ProfileAccountSection from './ProfileAccountSection';
import { useAuth } from '../context/useAuth';
import { isGoogleOnly } from '../lib/googleAuth';
import { todayDate } from '../data/treinoData';
import { startPauseFields } from '../lib/pause';
import { t } from '../lib/i18n';

// Grupo "Conta" do Perfil: trocar e-mail e senha, sair e apagar a conta. O
// estado dos campos novos fica aqui; o que fala com a conta vem do useAuth.
export default function ProfileAccountGroup({ user, toast }) {
  const { updateEmail, updatePassword, deleteAccount, logoutEverywhere, updateProfile } = useAuth();
  const [newEmail, setNewEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');

  async function handleUpdateEmail() {
    if (!newEmail.trim()) return;
    const { error } = await updateEmail(newEmail.trim());
    if (error) return toast(`⚠️ ${error}`);
    toast(t('✅ Confirme o e-mail enviado para a nova conta'));
    setNewEmail('');
  }

  async function handleUpdatePassword() {
    if (!newPassword) return;
    const firstPassword = isGoogleOnly(user);
    const { error } = await updatePassword(newPassword);
    if (error) return toast(`⚠️ ${error}`);
    toast(firstPassword ? t('✅ Senha criada. Agora você também entra com e-mail e senha.') : t('✅ Senha atualizada'));
    setNewPassword('');
  }

  async function handleLogoutEverywhere() {
    const { error } = await logoutEverywhere();
    if (error) toast(`⚠️ ${error}`);
  }

  async function handleDeleteAccount() {
    const { error } = await deleteAccount();
    if (error) toast(`⚠️ ${error}`);
  }

  // Alternativa a excluir: o mesmo modo pausa de Preferências, só que por mais tempo.
  async function handlePause(days) {
    const { error } = await updateProfile(startPauseFields(user.user_metadata || {}, todayDate(), days));
    toast(error ? `⚠️ ${t('Não foi possível pausar agora. Tente de novo.')}` : t('⏸ Pausa ativada por {days} dias', { days }));
  }

  return (
    <div className="section-group">
      <div className="section-group__label">{t('Conta')}</div>
      <ProfileAccountSection
        user={user}
        newEmail={newEmail} setNewEmail={setNewEmail} onUpdateEmail={handleUpdateEmail}
        newPassword={newPassword} setNewPassword={setNewPassword} onUpdatePassword={handleUpdatePassword}
        onDeleteAccount={handleDeleteAccount} onLogoutEverywhere={handleLogoutEverywhere} onPause={handlePause}
      />
    </div>
  );
}
