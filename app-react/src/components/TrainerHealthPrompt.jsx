import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useAuth } from '../context/useAuth';
import { fetchMyTrainer } from '../lib/trainer';
import { fetchShareHealth, setShareHealth } from '../lib/trainerHealth';

import { t } from '../lib/i18n';

// Quem já tinha personal antes da autorização de saúde: pergunta até a pessoa
// responder. Fechar sem escolher não compartilha nada e pergunta de novo depois.
export default function TrainerHealthPrompt() {
  const { user } = useAuth();
  const userId = user?.id;
  const [ask, setAsk] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!userId) return undefined;
    let active = true;
    fetchMyTrainer()
      .then(async trainer => {
        if (trainer && (await fetchShareHealth()) === null && active) setAsk(true);
      })
      .catch(() => { /* sem rede ou migration pendente: pergunta na próxima abertura */ });
    return () => { active = false; setAsk(false); };
  }, [userId]);

  if (!ask) return null;

  async function answer(share) {
    setBusy(true); setError('');
    try {
      await setShareHealth(share);
      setAsk(false);
    } catch {
      setError(t('❌ Não foi possível salvar'));
    } finally {
      setBusy(false);
    }
  }

  return createPortal(
    <div className="rating-modal" role="dialog" aria-modal="true" aria-labelledby="trainer-health-title">
      <div className="rating-modal__backdrop" onClick={() => setAsk(false)} />
      <div className="rating-modal__panel">
        <div className="rating-modal__header">
          <h3 className="rating-modal__title" id="trainer-health-title">{t('Seus dados de saúde agora dependem da sua autorização.')}</h3>
          <button type="button" className="rating-modal__close" aria-label={t('Fechar')} onClick={() => setAsk(false)}>✕</button>
        </div>
        <p className="app-rating__text">
          {t('Seu personal só vê seu peso, altura, medidas, check-ins, relatos de dor, observações dos treinos, lesões, restrições, medicamentos e respostas do PAR-Q se você permitir.')}
        </p>
        {error && <p className="profile-field__hint text-error" role="alert">{error}</p>}
        <button type="button" className="btn btn--primary btn--full" disabled={busy} onClick={() => answer(true)}>{t('Compartilhar')}</button>
        <button type="button" className="btn btn--ghost btn--full" disabled={busy} onClick={() => answer(false)}>{t('Não compartilhar')}</button>
      </div>
    </div>,
    document.body,
  );
}
