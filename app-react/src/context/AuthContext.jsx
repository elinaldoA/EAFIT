import { useEffect, useRef, useState } from 'react';
import { db } from '../lib/supabase';
import { AuthContext } from './useAuth';
import { translateAuthError, isEmailNotConfirmed, isSpecificAuthError } from '../lib/authErrors';
import { trackAuthEvent } from '../lib/tracking';
import { claimLocalData, clearUserLocalData } from '../lib/localData';
import { releaseDeviceNotices } from '../lib/deviceNotices';
import { isAdminAccount } from '../lib/adminGuard';
import { isAccountDeactivated } from '../lib/accountStatus';
import { takeEmailLink } from '../lib/emailLink';
import { storedUser, takeHeldSession } from '../lib/urlSession';
import { verifyLinkApart } from '../lib/linkSession';
import SwitchAccountDialog from '../components/SwitchAccountDialog';
import { takeOAuthError } from '../lib/oauthError';
import { isNative } from '../lib/native';
import { syncShareKinds } from '../lib/friends';
import { WEB_APP_URL, parseAuthUrl, startNativeGoogleLogin, listenNativeAuthUrls, closeAuthBrowser } from '../lib/nativeAuth';
import { pendingRef, clearRef } from '../lib/ambassadorRef';
import { pendingAttribution, clearAttribution } from '../lib/attribution';
import { clearPartnerCampaign, pendingPartnerCampaign } from '../lib/partnerCampaign';
import { pendingPersonalInvite } from '../lib/trainerInvite';
import { SIGNUP_ROLE_KEY, TRAINER_ROLE, pendingSignupRole, clearPendingSignupRole } from '../lib/trainerRequest';
import { syncLocalProfile } from '../lib/profileSync';
import { noteFreshLogin } from '../lib/biometricLock';
import { needsGoogleSignupFinish } from '../lib/googleAuth';

import { t, lang } from '../lib/i18n';
import { MIN_PASSWORD, MAX_PASSWORD } from '../lib/passwordRules';

function passwordProblem(password) {
  if (password.length < MIN_PASSWORD) return t('Senha: mínimo {MIN_PASSWORD} caracteres.', { MIN_PASSWORD });
  if (password.length > MAX_PASSWORD) return t('Senha: máximo {MAX_PASSWORD} caracteres.', { MAX_PASSWORD });
  return null;
}

// Links de e-mail (confirmação de cadastro, redefinição de senha) voltam pra
// esta mesma página do app (ex.: https://eafit.com.br/app/), não pra Site URL raiz
// do projeto Supabase. A URL precisa estar em Authentication → URL
// Configuration → Redirect URLs no dashboard.
function appUrl() {
  // No app Android o endereço é https://localhost: os e-mails usam o do site.
  if (isNative()) return WEB_APP_URL;
  return window.location.origin + window.location.pathname;
}

// E-mail de boas-vindas (melhor esforço). A função send-welcome só envia pra
// conta recém-criada e uma vez só, então chamar de novo não duplica. Chamadas
// que chegam juntas (cadastro e login ao mesmo tempo) viram uma só: a marca de
// "já enviado" só é gravada depois do envio, e duas em paralelo mandariam dois.
let welcomeInFlight = null;
function sendWelcomeEmail() {
  if (welcomeInFlight) return welcomeInFlight;
  // invoke devolve o erro em vez de lançar; a falha só some daqui, e o
  // retryWelcomeEmail tenta de novo na próxima abertura do app.
  welcomeInFlight = Promise.resolve(db.functions.invoke('send-welcome'))
    .catch(() => { /* sem e-mail, o cadastro segue */ })
    .finally(() => { welcomeInFlight = null; });
  return welcomeInFlight;
}

const WELCOME_RETRY_MS = 24 * 60 * 60 * 1000;

// Conta nova que ainda não tem a marca de boas-vindas (o envio da volta do
// cadastro falhou, ou o app fechou antes): tenta de novo ao abrir o app. A
// função confere a janela e a marca, então repetir não manda e-mail em dobro.
function retryWelcomeEmail(user) {
  if (!user || user.app_metadata?.welcome_email_at) return;
  const since = [user.created_at, user.email_confirmed_at].map(d => (d ? Date.parse(d) : NaN)).filter(Number.isFinite);
  if (!since.length || Date.now() - Math.max(...since) > WELCOME_RETRY_MS) return;
  sendWelcomeEmail();
}

// Primeira volta do Google: grava o que o cadastro por e-mail grava (aceite dos
// termos, idioma, origem) e manda o e-mail de boas-vindas. Falhando, devolve o
// usuário como veio e tenta de novo na próxima abertura (a conta é recente).
async function finishGoogleSignup(user) {
  if (!needsGoogleSignupFinish(user)) return user;
  // Mesmos dados do signup() por e-mail. Os gatilhos do banco que vinculam
  // embaixador e personal rodam também neste UPDATE (conta de menos de 1 dia).
  const ref = pendingRef();
  const personal = pendingPersonalInvite();
  const utm = pendingAttribution();
  const partnerCampaign = pendingPartnerCampaign();
  const signupRole = pendingSignupRole();
  const payload = {
    data: {
      termsAcceptedAt: new Date().toISOString(), lang,
      ...(signupRole ? { [SIGNUP_ROLE_KEY]: signupRole } : {}),
      ...(ref ? { ref: ref.code, refSource: ref.source } : {}),
      ...(personal ? { personal } : {}),
      ...(utm ? { utm } : {}),
      ...(partnerCampaign ? { partnerCampaign } : {}),
    },
  };
  // Uma segunda tentativa na hora (rede instável logo na volta do Google) e,
  // se ainda falhar, registro no painel: antes o erro sumia e a conta ficava
  // sem aceite, origem e e-mail de boas-vindas.
  let { data, error } = await db.auth.updateUser(payload);
  if (error) {
    await new Promise(resolve => setTimeout(resolve, 1500));
    ({ data, error } = await db.auth.updateUser(payload));
  }
  if (error) {
    trackAuthEvent('google_error', 'fechamento');
    return user;
  }
  trackAuthEvent('signup_ok');
  clearRef();
  clearAttribution();
  clearPartnerCampaign();
  clearPendingSignupRole();
  sendWelcomeEmail();
  return data?.user || user;
}

function isExistingAccountError(error) {
  return error.code === 'user_already_exists' || error.code === 'email_exists'
    || /already registered|already exists/i.test(error.message || '');
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  // Aberto pelo link de "Esqueci minha senha": o Supabase já cria uma sessão
  // válida e dispara PASSWORD_RECOVERY — o Shell mostra a tela de nova senha
  // antes de liberar o app (mesmo padrão de app-admin/AdminAuthContext).
  const [recoveryMode, setRecoveryMode] = useState(false);
  // Link de e-mail que não valeu (expirado ou já usado) ou conta desativada:
  // a tela de acesso abre mostrando o motivo.
  const [linkError, setLinkError] = useState('');
  // Pergunta "Entrar como x?" aberta por um link de outra conta.
  const [switchAsk, setSwitchAsk] = useState(null);
  // Enquanto a pergunta espera, os avisos de sessão não mexem na tela.
  const asking = useRef(false);

  // Aplica a sessão trazida por um link; com outra conta aberta, só depois de
  // confirmada. Devolve false quando a pessoa fica na conta atual.
  async function adoptSession(incoming, { recovery } = {}) {
    const { data: { session: current } } = await db.auth.getSession();
    const switching = !!current && current.user.id !== incoming.user.id;
    if (switching) {
      asking.current = true;
      const ok = await new Promise(resolve => setSwitchAsk({ email: incoming.user.email, currentEmail: current.user.email, resolve }));
      setSwitchAsk(null);
      asking.current = false;
      if (!ok) return false;
      setAuthLoading(true);
      await releaseDeviceNotices(); // ainda com a sessão da conta que sai
    }
    const { error } = await db.auth.setSession({ access_token: incoming.access_token, refresh_token: incoming.refresh_token });
    if (error) {
      setLinkError(translateAuthError(error));
      setAuthLoading(false);
      return false;
    }
    if (recovery) setRecoveryMode(true);
    return true;
  }

  // Link de e-mail (?token_hash=...). Sem conta aberta, troca direto no cliente
  // do app; com conta aberta, confere antes de quem é a sessão do link.
  async function openEmailLink(link) {
    if (!storedUser()) return db.auth.verifyOtp(link);
    const { error, session, discard } = await verifyLinkApart(link);
    if (error || !session) return { error };
    const adopted = await adoptSession(session, { recovery: link.type === 'recovery' });
    if (!adopted) discard();
    return { error: null, declined: !adopted };
  }

  // Sessão do endereço retida por lib/urlSession.js.
  async function openHeldSession(held) {
    const { data, error } = await db.auth.getUser(held.access_token);
    if (error || !data?.user) { setLinkError(translateAuthError(error || {})); return; }
    await adoptSession({ ...held, user: data.user }, { recovery: held.type === 'recovery' });
  }

  useEffect(() => {
    let active = true;

    // Conta de admin não usa o app (só o painel admin) e conta desativada não
    // entra: derruba a sessão e deixa a tela de acesso. Qualquer outra sessão
    // segue o fluxo normal.
    async function acceptSession(session) {
      const [isAdmin, deactivated] = session
        ? await Promise.all([isAdminAccount(session.user.id), isAccountDeactivated()])
        : [false, false];
      if (isAdmin || deactivated) {
        // Antes do signOut: a tela de acesso monta no SIGNED_OUT e já lê o motivo.
        if (deactivated && active) setLinkError(t('Esta conta foi desativada. Fale com o suporte.'));
        await releaseDeviceNotices();
        await db.auth.signOut();
        if (active) { setUser(null); setAuthLoading(false); }
        return;
      }
      if (!active) return;
      if (session) claimLocalData(session.user.id);
      const finishing = !!session && needsGoogleSignupFinish(session.user);
      const accepted = session ? await finishGoogleSignup(session.user) : null;
      if (!active) return;
      if (!finishing) retryWelcomeEmail(accepted);
      setUser(accepted);
      setAuthLoading(false);
    }

    // Aberto por um link de e-mail (?token_hash=..., ver lib/emailLink.js):
    // troca o código pela sessão antes de olhar a sessão guardada. Dando certo,
    // o supabase-js dispara PASSWORD_RECOVERY/SIGNED_IN no listener abaixo.
    // Voltou do Google sem entrar (cancelou, ou o login falhou lá).
    const failed = takeOAuthError();
    if (failed) {
      trackAuthEvent('google_error', failed.code);
      setLinkError(['otp_expired', 'user_banned'].includes(failed.code)
        ? translateAuthError(failed)
        : t('Não foi possível entrar com o Google. Tente de novo.'));
    }

    const link = takeEmailLink();
    const held = takeHeldSession();
    const verified = link
      ? openEmailLink(link)
        .then(({ error, declined }) => {
          if (error) { if (active) setLinkError(translateAuthError(error)); return; }
          // Cadastro com confirmação por e-mail: a conta só passa a valer aqui.
          if (link.type === 'signup' && !declined) sendWelcomeEmail();
        })
        .catch(err => console.error('verifyOtp:', err))
      : held
        ? openHeldSession(held).catch(err => console.error('held session:', err))
        : Promise.resolve();

    // Sem .catch(), uma falha aqui (comum logo após o reload forçado pelo
    // service worker no update do PWA, quando rede/sessão ainda estão se
    // reestabilizando) deixava authLoading travado em true pra sempre — e
    // como Shell só renderiza o app com authLoading=false, a tela (incluindo
    // o menu) sumia até fechar e reabrir o app.
    verified.then(() => db.auth.getSession())
      .then(({ data: { session } }) => acceptSession(session))
      .catch(err => {
        console.error('getSession:', err);
        if (active) setAuthLoading(false);
      });

    const { data: { subscription } } = db.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY') setRecoveryMode(true);
      // Com link de e-mail, quem libera a tela é o getSession depois do
      // verifyOtp — senão a tela de acesso piscava antes da de nova senha.
      if ((link || held) && event === 'INITIAL_SESSION') return;
      if (asking.current && session) return;
      if (!session) {
        if (event === 'SIGNED_OUT') clearUserLocalData();
        setUser(null);
        setAuthLoading(false);
        return;
      }
      // Fora do callback: o supabase-js não aceita chamadas dele dentro daqui.
      setTimeout(() => { acceptSession(session); }, 0);
    });

    return () => { active = false; subscription.unsubscribe(); };
  // eslint-disable-next-line react-hooks/exhaustive-deps -- só na abertura do app
  }, []);

  // App Android: o retorno do Google e os links de e-mail chegam como endereço
  // que abre o app (lib/nativeAuth.js). A sessão nova entra pelo listener acima.
  useEffect(() => {
    if (!isNative()) return undefined;
    return listenNativeAuthUrls(async raw => {
      const auth = parseAuthUrl(raw);
      if (!auth) return;
      closeAuthBrowser();
      try {
        if (auth.kind === 'error') { trackAuthEvent('google_error', 'retorno_app'); setLinkError(t('Não foi possível entrar com o Google. Tente de novo.')); return; }
        const { error, declined } = auth.kind === 'oauth'
          ? await db.auth.exchangeCodeForSession(auth.code)
          : await openEmailLink({ token_hash: auth.token_hash, type: auth.type });
        if (error) { setLinkError(translateAuthError(error)); return; }
        if (auth.kind === 'email' && auth.type === 'signup' && !declined) sendWelcomeEmail();
      } catch (err) {
        console.error('native auth url:', err);
      }
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps -- um ouvinte só
  }, []);

  const userId = user?.id;

  // Dados do Perfil que ficaram só no aparelho sobem para a conta (uma vez por
  // sessão), pra aparecerem em outros aparelhos e no painel admin.
  useEffect(() => {
    if (!userId) return undefined;
    let active = true;
    syncLocalProfile(user).then(updated => { if (active && updated) setUser(updated); });
    return () => { active = false; };
  // eslint-disable-next-line react-hooks/exhaustive-deps -- só ao trocar de conta
  }, [userId]);

  // Conta desativada com o app já aberto: o token guardado ainda vale por um
  // tempo, então cada volta para a tela confere de novo e encerra a sessão.
  useEffect(() => {
    if (!userId) return undefined;
    let active = true;
    async function check() {
      if (document.visibilityState !== 'visible' || !await isAccountDeactivated() || !active) return;
      setLinkError(t('Esta conta foi desativada. Fale com o suporte.'));
      await releaseDeviceNotices();
      await db.auth.signOut();
      clearUserLocalData();
      setUser(null);
    }
    document.addEventListener('visibilitychange', check);
    return () => { active = false; document.removeEventListener('visibilitychange', check); };
  }, [userId]);

  async function login(email, password) {
    const { data, error } = await db.auth.signInWithPassword({ email, password });
    if (error) {
      trackAuthEvent('login_error', isEmailNotConfirmed(error) ? 'email_not_confirmed' : error.code || 'outro');
      if (isEmailNotConfirmed(error)) return { error: translateAuthError(error), needsConfirmation: true };
      // Qualquer outra falha de credencial vira a mesma mensagem (não revela
      // se o e-mail existe); rede/limite de tentativas ganham texto próprio.
      return { error: isSpecificAuthError(error) ? translateAuthError(error) : t('E-mail ou senha inválidos.') };
    }
    if (await isAdminAccount(data.user.id)) {
      await db.auth.signOut();
      return { error: t('Esta conta é de administrador e acessa apenas o painel admin.') };
    }
    claimLocalData(data.user.id);
    noteFreshLogin(data.user.id);
    setUser(data.user);
    return {};
  }

  // Sai da página para o Google e volta para o app (appUrl). Entrar e criar
  // conta são o mesmo clique: conta nova é criada pelo Supabase e fechada em
  // finishGoogleSignup na volta.
  async function loginWithGoogle() {
    const { error } = isNative()
      ? await startNativeGoogleLogin(db)
      : await db.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: appUrl() } });
    if (error) {
      trackAuthEvent('google_error', 'inicio');
      return { error: t('Não foi possível entrar com o Google. Tente de novo.') };
    }
    return {};
  }

  // role 'trainer' ("Sou personal"): grava só signupRole; o pedido (nome, CREF)
  // acontece depois do login, em TrainerSignupPrompt.
  async function signup(email, password, role) {
    const problem = passwordProblem(password);
    if (problem) {
      trackAuthEvent('signup_error', password.length < MIN_PASSWORD ? 'senha_curta' : 'senha_longa');
      return { error: problem };
    }
    // Veio por link de embaixador: o banco vincula a conta pelo user_metadata.ref.
    // Link de personal: user_metadata.personal só conta o cadastro; o vínculo
    // espera o aluno autorizar (TrainerInvitePrompt).
    const ref = pendingRef();
    const personal = pendingPersonalInvite();
    // Origem da chegada (primeiro toque, 30 dias): Análises → Campanhas no painel.
    const utm = pendingAttribution();
    // Campanha de parceiro do link (lib/partnerCampaign.js): o cadastro conta para ela.
    const partnerCampaign = pendingPartnerCampaign();
    const { data, error } = await db.auth.signUp({
      email, password,
      options: {
        data: { termsAcceptedAt: new Date().toISOString(), lang, ...(ref ? { ref: ref.code, refSource: ref.source } : {}), ...(personal ? { personal } : {}), ...(utm ? { utm } : {}), ...(partnerCampaign ? { partnerCampaign } : {}), ...(role === TRAINER_ROLE ? { [SIGNUP_ROLE_KEY]: TRAINER_ROLE } : {}) },
        emailRedirectTo: appUrl(),
      },
    });
    if (error) {
      trackAuthEvent('signup_error', error.code || 'outro');
      // existingAccount: a tela leva a pessoa de volta ao login com o e-mail preenchido.
      return { error: translateAuthError(error), existingAccount: isExistingAccountError(error) };
    }
    // Com proteção contra enumeração de e-mail ligada, cadastrar um e-mail que
    // já tem conta confirmada não dá erro — volta um usuário sem identities.
    if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
      trackAuthEvent('signup_error', 'user_already_exists');
      return { error: translateAuthError({ code: 'user_already_exists' }), existingAccount: true };
    }
    trackAuthEvent('signup_ok');
    clearRef();
    clearAttribution();
    clearPartnerCampaign();
    if (data.session) {
      claimLocalData(data.user.id);
      setUser(data.user);
      sendWelcomeEmail();
      return {};
    }
    return { success: t('Conta criada! Enviamos um link de confirmação para o seu e-mail.') };
  }

  async function requestPasswordReset(email) {
    const { error } = await db.auth.resetPasswordForEmail(email, { redirectTo: appUrl() });
    if (error) return { error: translateAuthError(error) };
    // Mesma resposta exista ou não a conta — não revela quais e-mails estão cadastrados.
    return { success: t('Se houver uma conta com este e-mail, você vai receber um link para criar uma nova senha.') };
  }

  async function resendConfirmation(email) {
    const { error } = await db.auth.resend({ type: 'signup', email, options: { emailRedirectTo: appUrl() } });
    if (error) return { error: translateAuthError(error) };
    return { success: t('Link de confirmação reenviado. Confira também a caixa de spam.') };
  }

  function finishRecovery() {
    setRecoveryMode(false);
  }

  // O aparelho decide o que publicar no feed dos amigos: mantém a escolha da conta em dia.
  useEffect(() => { if (user) syncShareKinds(user.user_metadata); }, [user]);

  async function logout() {
    // Antes do signOut: apagar o token no banco exige a sessão.
    await releaseDeviceNotices();
    await db.auth.signOut();
    clearUserLocalData();
    setUser(null);
  }

  // Encerra a sessão em todos os aparelhos (escopo global do GoTrue), este inclusive.
  async function logoutEverywhere() {
    await releaseDeviceNotices();
    const { error } = await db.auth.signOut({ scope: 'global' });
    if (error) return { error: translateAuthError(error) };
    clearUserLocalData();
    setUser(null);
    return {};
  }

  async function updateProfile(fields) {
    const { data, error } = await db.auth.updateUser({ data: fields });
    if (!error && data?.user) setUser(data.user);
    return { error };
  }

  async function updateEmail(email) {
    const { error } = await db.auth.updateUser({ email: email.trim() }, { emailRedirectTo: appUrl() });
    return { error: error ? translateAuthError(error) : undefined };
  }

  async function updatePassword(password) {
    const problem = passwordProblem(password);
    if (problem) return { error: problem };
    const { data, error } = await db.auth.updateUser({ password });
    // Quem entrava só pelo Google passa a ter e-mail e senha: a tela precisa saber.
    if (!error && data?.user) setUser(data.user);
    return { error: error ? translateAuthError(error) : undefined };
  }

  async function deleteAccount() {
    if (!user) return { error: t('Não autenticado.') };
    const { error } = await db.functions.invoke('delete-account');
    if (error) {
      // A exclusão pede um login feito há pouco (Edge Function delete-account).
      const code = await error.context?.json?.().then((b) => b?.code, () => undefined);
      return {
        error: code === 'reauth_required'
          ? t('Por segurança, saia da conta, entre de novo e exclua em até 15 minutos.')
          : t('Não foi possível excluir a conta agora. Tente de novo em instantes.'),
      };
    }
    // Antes do signOut: o aviso de saída guardaria a atividade da conta excluída.
    clearUserLocalData({ discard: true });
    await db.auth.signOut();
    setUser(null);
    return {};
  }

  return (
    <AuthContext.Provider value={{
      user, authLoading, recoveryMode, linkError,
      login, loginWithGoogle, signup, logout, logoutEverywhere, requestPasswordReset, resendConfirmation, finishRecovery,
      updateProfile, updateEmail, updatePassword, deleteAccount,
    }}>
      {children}
      {switchAsk && <SwitchAccountDialog email={switchAsk.email} currentEmail={switchAsk.currentEmail} onAnswer={switchAsk.resolve} />}
    </AuthContext.Provider>
  );
}
