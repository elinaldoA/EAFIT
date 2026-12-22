import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useToast } from '../context/useToast';
import { useAuth } from '../context/useAuth';
import { fetchMyTrainerRequest, SIGNUP_ROLE_KEY, wantsTrainerSignup } from '../lib/trainerRequest';
import { hasWelcomeWorkout } from '../lib/welcomeWorkout';
import TrainerRequestPanel from './TrainerRequestPanel';
import { t } from '../lib/i18n';

// Quem escolheu "Sou personal" no cadastro (metadado signupRole) abre o app já
// depois do onboarding e do cartão "Seu plano está pronto" e vê o pedido de acesso
// uma vez. Enviou ou tocou em "Agora não": a chave sai do metadado e não volta.
// Quem já é personal ou já tem pedido só tem a chave limpa, sem diálogo.
export default function TrainerSignupPrompt() {
  const toast = useToast();
  const { user, updateProfile } = useAuth();
  const [open, setOpen] = useState(false);
  const checked = useRef(false);
  const wants = wantsTrainerSignup(user) && !!user?.email_confirmed_at;
  const userId = user?.id;

  // updateProfile muda a cada render: a ref mantém o efeito abaixo estável.
  const updateRef = useRef(updateProfile);
  updateRef.current = updateProfile;
  const clearRole = useCallback(() => Promise.resolve(updateRef.current({ [SIGNUP_ROLE_KEY]: null })).catch(() => { /* tenta de novo na próxima abertura */ }), []);

  useEffect(() => {
    if (!wants || checked.current) return undefined;
    let active = true;
    let timer;
    // Espera o cartão de boas-vindas do treino sair da frente (um diálogo por vez).
    const tick = async () => {
      if (hasWelcomeWorkout(userId)) { timer = setTimeout(tick, 1500); return; }
      try {
        const req = await fetchMyTrainerRequest();
        if (!active) return;
        checked.current = true;
        if (req) clearRole(); else setOpen(true);
      } catch { /* sem rede: pergunta na próxima abertura */ }
    };
    tick();
    return () => { active = false; clearTimeout(timer); };
  }, [wants, userId, clearRole]);

  if (!open) return null;

  function close() {
    setOpen(false);
    clearRole();
  }

  return createPortal(
    <div className="rating-modal" role="dialog" aria-modal="true" aria-labelledby="trainer-signup-title">
      <div className="rating-modal__backdrop" onClick={close} />
      <div className="rating-modal__panel">
        <div className="rating-modal__header">
          <h3 className="rating-modal__title" id="trainer-signup-title">{t('🧑‍🏫 Peça o acesso de personal')}</h3>
          <button type="button" className="rating-modal__close" aria-label={t('Fechar')} onClick={close}>✕</button>
        </div>
        <TrainerRequestPanel toast={toast} onSubmitted={clearRole} onDismiss={close} />
      </div>
    </div>,
    document.body,
  );
}
