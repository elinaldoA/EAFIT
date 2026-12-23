import { useId, useState } from 'react';

import { t } from '../lib/i18n';
// Campo de senha com botão de mostrar/ocultar — no celular, sem ver o que foi
// digitado, errar a senha no cadastro é o motivo nº 1 de "não consigo entrar".
// `invalid` + `errorId`: o campo fica aria-invalid e descrito pela mensagem de erro do formulário.
export default function PasswordInput({ label, value, onChange, autoComplete, autoFocus, minLength, hint, invalid = false, errorId }) {
  const id = useId();
  const [visible, setVisible] = useState(false);
  return (
    <div className="field">
      <label className="field__label" htmlFor={id}>{label}</label>
      <div className="password-input">
        <input
          id={id}
          className="input"
          type={visible ? 'text' : 'password'}
          value={value}
          onChange={e => onChange(e.target.value)}
          autoComplete={autoComplete}
          autoFocus={autoFocus}
          minLength={minLength}
          required
          aria-invalid={invalid || undefined}
          aria-describedby={[invalid ? errorId : null, hint ? `${id}-hint` : null].filter(Boolean).join(' ') || undefined}
        />
        <button
          type="button"
          className="password-input__toggle"
          onClick={() => setVisible(v => !v)}
          aria-label={visible ? t('Ocultar senha') : t('Mostrar senha')}
          aria-pressed={visible}
        >
          {visible ? t('Ocultar') : t('Mostrar')}
        </button>
      </div>
      {hint && <p className="field__hint" id={`${id}-hint`}>{hint}</p>}
    </div>
  );
}
