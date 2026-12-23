import { t } from '../lib/i18n';

// Escolha do esporte (módulo do app, modules/registry.js): um cartão por
// esporte, com ícone, nome e uma frase do que a pessoa ganha. Com um módulo só
// disponível não há o que escolher e nada aparece. `value` vazio = nada
// marcado ainda (o onboarding pede uma escolha de verdade).
// Teclado: grupo de rádio com um só ponto de Tab (o marcado, ou o primeiro se
// nada estiver marcado); as setas movem a escolha, Home/End vão às pontas.
const KEY_STEP = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

export default function SportPicker({ id, value, onChange, modules, small = false }) {
  if (!modules || modules.length < 2) return null;
  const marked = modules.findIndex(m => m.id === value);
  const tabStop = marked >= 0 ? marked : 0;
  function onKeyDown(e, index) {
    let next = null;
    if (e.key in KEY_STEP) next = (index + KEY_STEP[e.key] + modules.length) % modules.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = modules.length - 1;
    if (next === null) return;
    e.preventDefault();
    onChange(modules[next].id);
    e.currentTarget.parentElement.querySelectorAll('[role="radio"]')[next]?.focus();
  }
  return (
    <div className="profile-field">
      <span className="profile-field__label" id={`${id}-label`}>{t('Qual é a sua vibe?')}</span>
      <div className={`sport-cards${small ? ' sport-cards--sm' : ''}`} role="radiogroup" aria-labelledby={`${id}-label`}>
        {modules.map((m, i) => {
          const on = m.id === value;
          return (
            <button
              key={m.id} type="button" role="radio" aria-checked={on} tabIndex={i === tabStop ? 0 : -1}
              className={`sport-card${on ? ' sport-card--on' : ''}`} onClick={() => onChange(m.id)} onKeyDown={e => onKeyDown(e, i)}
            >
              <span className="sport-card__icon" aria-hidden="true">{m.icon}</span>
              <strong className="sport-card__name">{m.label}</strong>
              {m.blurb && <span className="sport-card__blurb">{m.blurb}</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}
