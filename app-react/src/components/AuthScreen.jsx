import { useEffect, useId, useRef, useState } from 'react';
import { useAuth } from '../context/useAuth';
import logoMark from '../assets/app-icon.webp';
import PasswordInput from './PasswordInput';
import { MIN_PASSWORD } from '../lib/passwordRules';
import LanguageSwitch from './LanguageSwitch';
import { isKnownUser } from '../lib/knownUser';
import { recordVisit } from '../lib/pageVisits';
import { visibleInvite, fetchInviteName } from '../lib/trainerInvite';
import { trackAuthEvent } from '../lib/tracking';
import { isInAppBrowser } from '../lib/inAppBrowser';
import InAppBrowserNotice from './InAppBrowserNotice';
import { t, lang } from '../lib/i18n';
import Wordmark from './Wordmark';
import LogoMark from './LogoMark';
import { useSportModule } from '../hooks/useSportModule';
import { unreleasedSportNotice } from '../lib/sportModule';
import { TRAINER_ROLE, rememberSignupRole } from '../lib/trainerRequest';

// Só o formato básico (algo@algo.algo); o resto o Supabase confere.
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Espera entre reenvios do link: o Supabase limita e-mails por hora.
const RESEND_WAIT_S = 30;

const MODES = {
  // "Entrar" também é "participar" nos clubes/desafios (en/run.js traduz como
  // "Join"), então aqui o inglês vem direto em vez de passar pelo dicionário.
  login: lang === 'en'
    ? { title: 'Sign in', submit: 'Sign in', busy: 'Signing in…' }
    : { title: 'Entrar', submit: 'Entrar', busy: 'Entrando…' },
  signup: { title: t('Criar conta'), submit: t('Criar conta'), busy: t('Criando conta…') },
  forgot: { title: t('Recuperar senha'), submit: t('Enviar link'), busy: t('Enviando…') },
};

export default function AuthScreen() {
  const { login, loginWithGoogle, signup, requestPasswordReset, resendConfirmation, linkError } = useAuth();
  const emailId = useId();
  const msgId = `${emailId}-msg`;
  // Link ?esporte=<módulo> de um esporte que ainda não abriu: avisa que o cadastro cai em Musculação.
  const { released } = useSportModule();
  const sportNotice = unreleasedSportNotice(released);
  const [mode, setMode] = useState(() => (isKnownUser() ? 'login' : 'signup'));
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  // `field` (email | password): campo que causou o erro, marcado como inválido.
  const [msg, setMsg] = useState(() => (linkError ? { text: linkError, type: 'error' } : { text: '', type: '' }));
  const [needsConfirmation, setNeedsConfirmation] = useState(false);
  // "Sou aluno" (padrão) ou "Sou personal": só liga o pedido de acesso depois do login.
  const [role, setRole] = useState('student');
  const [busy, setBusy] = useState(false);
  const [googleError, setGoogleError] = useState('');
  const [blockedGoogle, setBlockedGoogle] = useState(false);
  // E-mail para onde foi o link de confirmação do cadastro ('' = tela normal).
  const [sentTo, setSentTo] = useState('');
  const [resendIn, setResendIn] = useState(0);
  const checkTitleRef = useRef(null);
  const [confirmMsg, setConfirmMsg] = useState({ text: '', type: '' });

  // Criar conta e entrar dependem do servidor: avisa e trava os envios sem rede.
  const [offline, setOffline] = useState(() => typeof navigator !== 'undefined' && navigator.onLine === false);
  useEffect(() => {
    const on = () => setOffline(false);
    const off = () => setOffline(true);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); };
  }, []);

  // Topo do funil do painel admin: quem chega aqui sem sessão.
  useEffect(() => { recordVisit('acesso'); }, []);

  // Chegou pelo link de convite de um personal: mostra quem convidou.
  const [inviter, setInviter] = useState('');
  useEffect(() => {
    const code = visibleInvite();
    if (!code) return undefined;
    let active = true;
    fetchInviteName(code).then(name => { if (active && name) setInviter(name); }).catch(() => { /* sem aviso */ });
    return () => { active = false; };
  }, []);

  // Leitor de tela e teclado vão para o título da tela nova.
  useEffect(() => { if (sentTo) checkTitleRef.current?.focus(); }, [sentTo]);

  // Contagem regressiva do reenvio na tela "Confira seu e-mail".
  useEffect(() => {
    if (resendIn <= 0) return undefined;
    const id = setTimeout(() => setResendIn(v => v - 1), 1000);
    return () => clearTimeout(id);
  }, [resendIn]);

  // Começou a preencher o cadastro (1 vez por sessão; ver lib/tracking.js).
  useEffect(() => {
    if (mode === 'signup' && (email || password)) trackAuthEvent('signup_start');
  }, [mode, email, password]);

  // Mexeu no campo que causou o erro: a mensagem (e a marca de inválido) some.
  function clearFieldError(field) {
    if (msg.field === field) setMsg({ text: '', type: '' });
  }

  function switchMode(next) {
    setMode(next);
    setMsg({ text: '', type: '' });
    setGoogleError('');
    setBlockedGoogle(false);
    setNeedsConfirmation(false);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    const cleanEmail = email.trim();
    const signingUp = mode === 'signup';
    if (signingUp) trackAuthEvent('signup_submit');
    if (!cleanEmail) {
      if (signingUp) trackAuthEvent('signup_error', 'sem_email');
      setMsg({ text: t('Informe seu e-mail.'), type: 'error', field: 'email' }); return;
    }
    if (!EMAIL_RE.test(cleanEmail)) {
      if (signingUp) trackAuthEvent('signup_error', 'email_invalido');
      setMsg({ text: t('E-mail inválido.'), type: 'error', field: 'email' }); return;
    }
    if (mode !== 'forgot' && !password) {
      if (signingUp) trackAuthEvent('signup_error', 'sem_senha');
      setMsg({ text: t('Informe sua senha.'), type: 'error', field: 'password' }); return;
    }

    setBusy(true);
    setNeedsConfirmation(false);
    let result;
    try {
      if (mode === 'login') result = await login(cleanEmail, password);
      else if (mode === 'signup') result = await signup(cleanEmail, password, role === 'trainer' ? TRAINER_ROLE : undefined);
      else result = await requestPasswordReset(cleanEmail);
    } catch {
      result = { error: t('Não foi possível concluir agora. Tente de novo em instantes.') };
    } finally {
      setBusy(false);
    }

    if (result.existingAccount) {
      // E-mail que já tem conta: volta para o login (e-mail mantido, senha limpa)
      // com o aviso, em vez de deixar a pessoa na tela de cadastro.
      setMode('login');
      setPassword('');
      setNeedsConfirmation(false);
      setGoogleError('');
      setMsg({ text: result.error, type: 'error', field: 'email' });
    } else if (result.error) {
      setMsg({ text: result.error, type: 'error' });
      setNeedsConfirmation(!!result.needsConfirmation);
    } else if (result.success && signingUp) {
      // Cadastro que espera confirmação de e-mail: tela própria, em vez de uma
      // linha de aviso embaixo do formulário.
      setSentTo(cleanEmail);
      setResendIn(RESEND_WAIT_S);
      setConfirmMsg({ text: '', type: '' });
      setPassword('');
      setMsg({ text: '', type: '' });
    } else if (result.success) {
      setMsg({ text: result.success, type: 'success' });
    } else {
      setMsg({ text: '', type: '' });
    }
  }

  // Entrar e criar conta são o mesmo clique no Google; conta nova é criada lá.
  // Aceite dos Termos: o aviso sob o botão de enviar vale para e-mail e Google.
  // No Google, é gravado na primeira volta.
  async function handleGoogle() {
    // Navegador de dentro de outro app: o Google recusaria o login.
    if (isInAppBrowser()) {
      trackAuthEvent('google_click', 'navegador_interno');
      setBlockedGoogle(true);
      return;
    }
    trackAuthEvent('google_click', mode);
    // "Sou personal" atravessa o retorno do Google guardado no aparelho.
    rememberSignupRole(mode === 'signup' && role === 'trainer' ? TRAINER_ROLE : null);
    setBusy(true);
    setGoogleError('');
    let result;
    try {
      result = await loginWithGoogle();
    } catch {
      result = { error: t('Não foi possível concluir agora. Tente de novo em instantes.') };
    } finally {
      // Deu certo: a página sai para o Google. Só volta aqui se falhar.
      setBusy(false);
    }
    if (result.error) setGoogleError(result.error);
  }

  async function handleResend() {
    setBusy(true);
    let result;
    try {
      result = await resendConfirmation(email.trim());
    } catch {
      result = { error: t('Não foi possível concluir agora. Tente de novo em instantes.') };
    } finally {
      setBusy(false);
    }
    setMsg(result.error ? { text: result.error, type: 'error' } : { text: result.success, type: 'success' });
    if (!result.error) setNeedsConfirmation(false);
  }

  async function handleResendFromCheck() {
    if (resendIn > 0 || busy) return;
    setBusy(true);
    let result;
    try {
      result = await resendConfirmation(sentTo);
    } catch {
      result = { error: t('Não foi possível concluir agora. Tente de novo em instantes.') };
    } finally {
      setBusy(false);
    }
    setConfirmMsg(result.error ? { text: result.error, type: 'error' } : { text: result.success, type: 'success' });
    if (!result.error) setResendIn(RESEND_WAIT_S);
  }

  // "Usar outro e-mail": volta ao cadastro com o e-mail à mão para corrigir.
  function backToSignup() {
    setEmail(sentTo);
    setSentTo('');
    setConfirmMsg({ text: '', type: '' });
    setMsg({ text: '', type: '' });
  }

  function goToLogin() {
    setSentTo('');
    setConfirmMsg({ text: '', type: '' });
    switchMode('login');
  }

  const labels = MODES[mode];
  const emailInvalid = msg.type === 'error' && msg.field === 'email';

  return (
    <div id="authScreen" className="auth-screen">
      <div className="auth-inner">
        {/* No topo: no fim da página ficava abaixo da dobra em celulares menores. */}
        <LanguageSwitch id="authLang" compact />
        <div className="auth-logo">
          <LogoMark className="auth-logo__icon" src={logoMark} />
          <h1 className="auth-logo__name"><Wordmark /></h1>
          {/* Quem vai criar conta precisa saber para quê; vale também no celular. */}
          {mode === 'signup' && !inviter ? (
            <>
              <p className="auth-logo__headline">{t('Seu plano de treino pronto em poucos minutos')}</p>
              <ul className="auth-logo__list">
                <li>{t('Plano para o seu objetivo')}</li>
                <li>{t('Registro de cada série')}</li>
                <li>{t('Funciona sem internet')}</li>
              </ul>
            </>
          ) : (
            <p className="auth-logo__tagline">{t('Seu treino, sempre com você')}</p>
          )}
          {mode === 'signup' && sportNotice && <p className="auth-invite" role="status">{sportNotice}</p>}
          {inviter && (
            <p className="auth-invite">{t('🤝 {name} convidou você para treinar com acompanhamento. Crie sua conta (ou entre) para aceitar.', { name: inviter })}</p>
          )}
          <a className="auth-logo__more" href="../">{t('Conheça o app →')}</a>
        </div>

        {offline && (
          <p className="auth-offline" role="status">
            <strong>{t('Sem conexão')}</strong> · {t('Criar conta e entrar precisam de internet.')}
          </p>
        )}

        {sentTo ? (
          <div className="auth-form auth-check" role="status">
            <h2 className="auth-form__title auth-form__title--center" tabIndex={-1} ref={checkTitleRef}>{t('Confira seu e-mail')}</h2>
            <p className="auth-check__text">{t('Enviamos um link de confirmação para')}</p>
            <p className="auth-check__email">{sentTo}</p>
            <p className="auth-check__text">{t('Toque no link para ativar a conta e continuar. Pode levar um minuto; confira também a caixa de spam.')}</p>
            <button type="button" className="btn btn--outline btn--full" disabled={busy || offline || resendIn > 0} onClick={handleResendFromCheck}>
              {resendIn > 0 ? t('Reenviar link em {s}s', { s: resendIn }) : t('Reenviar link de confirmação')}
            </button>
            <p key={confirmMsg.type} className={`auth-form__msg${confirmMsg.type ? ' auth-form__msg--' + confirmMsg.type : ''}`} role={confirmMsg.type === 'error' ? 'alert' : 'status'}>{confirmMsg.text}</p>
            <button type="button" className="auth-form__link" onClick={backToSignup}>{t('E-mail errado? Usar outro e-mail')}</button>
            <button type="button" className="auth-form__link" onClick={goToLogin}>{t('Já confirmei: entrar')}</button>
          </div>
        ) : (
        <form className="auth-form" onSubmit={handleSubmit} noValidate>
          {mode === 'forgot' && (
            <div className="auth-form__intro">
              <h2 className="auth-form__title">{labels.title}</h2>
              <p className="auth-form__subtitle">{t('Informe o e-mail da sua conta e enviaremos um link para criar uma nova senha.')}</p>
            </div>
          )}
          {mode !== 'forgot' && <h2 className={mode === 'signup' ? 'auth-form__title auth-form__title--hidden' : 'auth-form__title auth-form__title--center'}>{labels.title}</h2>}

          {mode === 'signup' && (
            <div className="auth-role-block">
              <div className="auth-role" role="radiogroup" aria-label={t('Tipo de conta')}>
                {[['student', t('Sou aluno')], ['trainer', t('Sou personal')]].map(([key, label]) => (
                  <button
                    key={key} type="button" role="radio" aria-checked={role === key}
                    className={role === key ? 'auth-role__opt auth-role__opt--active' : 'auth-role__opt'}
                    onClick={() => setRole(key)}
                  >{label}</button>
                ))}
              </div>
              {role === 'trainer' && <p className="auth-role__hint">{t('Depois de criar a conta, você pede o acesso de personal com seu CREF.')}</p>}
            </div>
          )}

          {mode !== 'forgot' && (
            <div className="auth-google-block">
              <button type="button" className="btn btn--outline btn--full auth-google" disabled={busy || offline} onClick={handleGoogle}>
                <svg className="auth-google__icon" viewBox="0 0 48 48" aria-hidden="true" focusable="false">
                  <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                  <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                  <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                  <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
                </svg>
                {t('Continuar com o Google')}
              </button>
              {blockedGoogle && <InAppBrowserNotice />}
              {googleError && <p className="auth-form__msg auth-form__msg--error" role="alert">{googleError}</p>}
              <div className="auth-divider" role="separator"><span>{t('ou')}</span></div>
            </div>
          )}


          <div className="field">
            <label className="field__label" htmlFor={emailId}>{t('E-mail')}</label>
            <input
              id={emailId} type="email" className="input" inputMode="email"
              autoComplete={mode === 'signup' ? 'email' : 'username'} autoCapitalize="none" spellCheck={false}
              value={email} onChange={e => { setEmail(e.target.value); clearFieldError('email'); }} required
              aria-invalid={emailInvalid || undefined} aria-describedby={emailInvalid ? msgId : undefined}
            />
          </div>

          {mode !== 'forgot' && (
            <PasswordInput
              key={mode}
              label={t('Senha')}
              value={password}
              onChange={value => { setPassword(value); clearFieldError('password'); }}
              autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
              minLength={mode === 'signup' ? MIN_PASSWORD : undefined}
              hint={mode === 'signup' ? t('Mínimo de 8 caracteres.') : undefined}
              invalid={msg.type === 'error' && msg.field === 'password'} errorId={msgId}
            />
          )}

          {mode === 'login' && (
            <button type="button" className="auth-form__link auth-form__link--right" onClick={() => switchMode('forgot')}>
              {t('Esqueci minha senha')}
            </button>
          )}

          <button type="submit" className="btn btn--primary btn--full" disabled={busy || offline}>
            {busy ? labels.busy : labels.submit}
          </button>

          {mode !== 'forgot' && (
            <p className="auth-form__legal">
              {mode === 'signup' ? t('Ao criar a conta, você aceita os') : t('Ao continuar com o Google, você aceita os')} <a href="legal/termos.html" target="_blank" rel="noopener noreferrer">{t('Termos de Uso')}</a> {t('e a')}{' '}
              <a href="legal/privacidade.html" target="_blank" rel="noopener noreferrer">{t('Política de Privacidade')}</a>.
            </p>
          )}

          <p key={msg.type} id={msgId} className={`auth-form__msg${msg.type ? ' auth-form__msg--' + msg.type : ''}`} role={msg.type === 'error' ? 'alert' : 'status'}>
            {msg.text}
          </p>

          {needsConfirmation && (
            <button type="button" className="btn btn--outline btn--full" disabled={busy || offline} onClick={handleResend}>
              {t('Reenviar link de confirmação')}
            </button>
          )}

          {mode !== 'forgot' && (
            <p className="auth-form__switch">
              {mode === 'login' ? t('Ainda não tem conta?') : t('Já tem conta?')}{' '}
              <button type="button" className="auth-form__link" onClick={() => switchMode(mode === 'login' ? 'signup' : 'login')}>
                {MODES[mode === 'login' ? 'signup' : 'login'].title}
              </button>
            </p>
          )}

          {mode === 'forgot' && (
            <button type="button" className="auth-form__link" onClick={() => switchMode('login')}>
              {t('← Voltar para o login')}
            </button>
          )}
        </form>
        )}

      </div>
    </div>
  );
}
