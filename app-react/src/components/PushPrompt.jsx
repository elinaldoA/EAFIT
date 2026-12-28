import { useEffect, useState } from 'react';
import { useAuth } from '../context/useAuth';
import { useToast } from '../context/useToast';
import { useReminders } from '../hooks/useReminders';
import { useNotificationPermission } from '../hooks/useNotificationPermission';
import { isReminderSupported } from '../lib/notifications';
import { isNative } from '../lib/native';
import { isPushSupported } from '../lib/pushSubscriptions';
import { shouldOfferPush, readDismissedAt, markPushPromptDismissed } from '../lib/pushPrompt';

import { t } from '../lib/i18n';
// Convite dentro do resumo do treino: "quer ser lembrado de treinar?". Só
// aparece se ainda faz sentido (ver shouldOfferPush). Ativar usa o mesmo fluxo
// do Perfil (permissão do navegador + inscrição push no servidor).
// running: versão do módulo de corrida (aba Início), em cartão e com o texto de corrida.
// sport: 'caminhada' ou 'ciclismo' (aba Início do Walk e do Bike), também em cartão.
const SPORT_TEXT = {
  caminhada: () => [t('🔔 Quer ser avisado para caminhar?'), t('Ative os avisos e receba o resumo da sua semana e incentivos para caminhar, mesmo com o app fechado.')],
  ciclismo: () => [t('🔔 Quer ser avisado para pedalar?'), t('Ative os avisos e receba o resumo da sua semana e incentivos para pedalar, mesmo com o app fechado.')],
};

export default function PushPrompt({ running = false, card = false, onOffer = null, sport = null }) {
  const { user } = useAuth();
  const toast = useToast();
  const [remindersEnabled, toggleReminders] = useReminders(toast, user);
  const [hidden, setHidden] = useState(false);
  const [permission] = useNotificationPermission();

  const offer = !hidden && shouldOfferPush({
    notificationsSupported: isReminderSupported(),
    pushSupported: isNative() || isPushSupported(), // no app o push é FCM
    permission,
    remindersEnabled,
    dismissedAt: readDismissedAt(),
  });
  const visible = offer && !!user;
  // Avisa a tela que o convite está à mostra (o "Primeiros passos" esconde o item repetido).
  useEffect(() => {
    if (!visible || !onOffer) return undefined;
    onOffer(true);
    return () => onOffer(false);
  }, [visible, onOffer]);
  if (!visible) return null;

  async function handleEnable() {
    await toggleReminders();
    setHidden(true);
  }

  function handleDismiss() {
    markPushPromptDismissed();
    setHidden(true);
  }

  const other = SPORT_TEXT[sport]?.();

  return (
    <div className={running || card || other ? 'dash-card push-prompt' : 'summary-section push-prompt'}>
      {running || other
        ? <strong>{other ? other[0] : t('🔔 Quer ser avisado para correr?')}</strong>
        : <div className="summary-section__title">{t('🔔 Quer ser lembrado de treinar?')}</div>}
      <p className="push-prompt__text">
        {other ? other[1] : running
          ? t('Ative os avisos e receba o resumo da sua semana e incentivos para correr, mesmo com o app fechado.')
          : t('Ative os lembretes e receba um empurrãozinho no horário do treino, mesmo com o app fechado.')}
      </p>
      <div className="push-prompt__actions">
        <button type="button" className="btn btn--primary btn--sm" onClick={handleEnable}>{t('Ativar lembretes')}</button>
        <button type="button" className="btn btn--outline btn--sm" onClick={handleDismiss}>{t('Agora não')}</button>
      </div>
    </div>
  );
}
