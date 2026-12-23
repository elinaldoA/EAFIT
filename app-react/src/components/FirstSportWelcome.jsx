import { useState } from 'react';
import { createPortal } from 'react-dom';
import { getModalRoot } from '../lib/modalRoot';
import { hasWelcomeWorkout, clearWelcomeWorkout } from '../lib/welcomeWorkout';
import { t } from '../lib/i18n';

// Cartão final do cadastro nos módulos sem plano de musculação (Corrida e
// Caminhada): o equivalente do "Seu plano está pronto" (FirstWorkoutWelcome),
// com o próximo passo certo para o módulo, que é gravar a primeira atividade.
// Usa a mesma marca do cadastro (lib/welcomeWorkout.js): aparece uma vez.
const COPY = {
  corrida: {
    tab: 'gravar',
    title: () => t('🏃 Tudo pronto para correr'),
    text: () => t('Seu próximo passo é gravar a primeira corrida: o GPS mede distância e ritmo, e a voz avisa a cada quilômetro.'),
    cta: () => t('Gravar minha primeira corrida'),
  },
  caminhada: {
    tab: 'caminhar',
    title: () => t('🚶 Tudo pronto para caminhar'),
    text: () => t('Seu próximo passo é gravar a primeira caminhada: o GPS e o sensor do aparelho contam distância e passos para a sua meta.'),
    cta: () => t('Gravar minha primeira caminhada'),
  },
};

export default function FirstSportWelcome({ sportId, userId, onNavigate }) {
  const copy = COPY[sportId];
  const [open, setOpen] = useState(() => !!copy && hasWelcomeWorkout(userId));
  if (!open) return null;
  const close = () => { clearWelcomeWorkout(userId); setOpen(false); };
  return createPortal(
    <div className="rating-modal" role="dialog" aria-modal="true" aria-labelledby="welcome-sport-title">
      <div className="rating-modal__backdrop" />
      <div className="rating-modal__panel">
        <div className="rating-modal__header">
          <h3 className="rating-modal__title" id="welcome-sport-title">{copy.title()}</h3>
        </div>
        <p className="app-rating__text">{copy.text()}</p>
        <div className="quick__actions">
          <button type="button" className="btn btn--ghost btn--sm" onClick={close}>{t('Agora não')}</button>
          <button type="button" className="btn btn--primary btn--sm" onClick={() => { close(); onNavigate(copy.tab); }}>{copy.cta()}</button>
        </div>
      </div>
    </div>,
    getModalRoot()
  );
}
