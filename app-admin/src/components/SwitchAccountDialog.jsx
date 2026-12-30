import { useRef } from 'react';
import { useDialogFocus } from '../lib/useDialogFocus';

// Um link abriu a sessão de outra conta com uma já aberta no painel: só troca se
// a pessoa confirmar.
export default function SwitchAccountDialog({ email, currentEmail, onAnswer }) {
  const boxRef = useRef(null);
  useDialogFocus(boxRef, true);

  return (
    <div className="idle-warning">
      <div ref={boxRef} className="idle-warning__box" role="alertdialog" aria-modal="true" aria-labelledby="switch-title" aria-describedby="switch-msg"
        onKeyDown={e => { if (e.key === 'Escape') onAnswer(false); }}>
        <h2 id="switch-title" className="section-title">Entrar como {email}?</h2>
        <p id="switch-msg">Este link abre outra conta e encerra a de {currentEmail} neste painel. Se não foi você que pediu o link, continue na conta atual.</p>
        <div className="actions-row">
          <button type="button" className="btn btn--primary" autoFocus onClick={() => onAnswer(false)}>Continuar na conta atual</button>
          <button type="button" className="btn" onClick={() => onAnswer(true)}>Entrar como {email}</button>
        </div>
      </div>
    </div>
  );
}
