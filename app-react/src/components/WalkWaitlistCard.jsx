import { useEffect, useState } from 'react';
import CollapsibleCard from './CollapsibleCard';
import { inWalkWaitlist, joinWalkWaitlist } from '../lib/walkWaitlist';
import { trackEvent } from '../lib/tracking';
import { t } from '../lib/i18n';

// Perfil: convite para o pré-cadastro do EAFIT Walk, só enquanto o módulo ainda
// não está disponível para a conta. Um toque: o e-mail é o da conta.
export default function WalkWaitlistCard({ toast }) {
  const [joined, setJoined] = useState(null); // null = ainda consultando
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    inWalkWaitlist().then(v => { if (alive) setJoined(v === true); });
    return () => { alive = false; };
  }, []);

  async function handleJoin() {
    setBusy(true);
    try {
      await joinWalkWaitlist();
      trackEvent('feature', 'walk_waitlist');
      setJoined(true);
      toast(t('✅ Pronto! Avisamos você quando o EAFIT Walk abrir'));
    } catch {
      toast(t('⚠️ Não foi possível salvar — tente novamente'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <CollapsibleCard
      icon="🚶" title="EAFIT Walk"
      summary={joined ? t('Você está na lista de espera') : t('Em breve · quero ser avisado')}
    >
      <p className="profile-field__hint">
        {t('Vem aí um jeito do EAFIT para quem caminha. É a mesma conta, sem novo cadastro.')}
      </p>
      {joined ? (
        <p className="profile-field__hint">{t('Você está na lista. Vamos avisar assim que abrir.')}</p>
      ) : (
        <button type="button" className="btn btn--primary btn--full" disabled={busy || joined === null} onClick={handleJoin}>
          {busy ? t('Salvando…') : t('Quero ser avisado')}
        </button>
      )}
    </CollapsibleCard>
  );
}
