import { db } from './supabase';
import { t } from './i18n';

// Pedido de acesso de personal (Perfil → Sou personal trainer, ou logo depois do
// cadastro de quem escolheu "Sou personal"). O admin confere o CREF e libera; SQL em
// supabase/migrations/20261128190000_trainer_verification.sql.

// Mesma regra de normalize_cref no banco: "12345 g sp" → "012345-G/SP".
export function normalizeCref(raw) {
  const m = /^\s*([0-9]{3,6})\s*[-/ ]?\s*([GP])\s*[-/ ]?\s*([A-Z]{2})\s*$/.exec(String(raw || '').toUpperCase());
  return m ? `${m[1].padStart(6, '0')}-${m[2]}/${m[3]}` : null;
}

// Função (não constante): t() lido no carregamento do módulo congelava o idioma.
function errorMessages() {
  return {
    invalid_cref: t('CREF inválido. Use o formato 012345-G/SP.'),
    invalid_name: t('Informe seu nome completo.'),
    already_pending: t('Você já tem um pedido em análise.'),
    already_trainer: t('Seu acesso de personal já está liberado.'),
    not_authorized: t('Sua sessão não permite este pedido. Entre de novo e tente outra vez.'),
    rate_limited: t('Muitas tentativas seguidas. Aguarde um pouco e tente de novo.'),
    email_not_confirmed: t('Confirme seu e-mail antes de pedir o acesso de personal.'),
  };
}

export function friendlyTrainerRequestError(err) {
  const msg = String(err?.message || '');
  const errors = errorMessages();
  const key = Object.keys(errors).find(k => msg.includes(k));
  return key ? errors[key] : t('Não foi possível concluir. Tente de novo.');
}

export async function fetchMyTrainerRequest() {
  const { data, error } = await db.rpc('my_trainer_request');
  if (error) throw error;
  return data || null;
}

export async function requestTrainerAccess(name, cref, note) {
  const { error } = await db.rpc('request_trainer_access', { p_name: name, p_cref: cref, p_note: note || '' });
  if (error) throw error;
}

// "Sou personal" no cadastro. O metadado só decide se a interface abre o pedido:
// nome e CREF nunca vão para o metadado, e quem libera o acesso é o admin.
// (A chave `personal` é outra coisa: o código de convite lido pelos gatilhos.)
export const SIGNUP_ROLE_KEY = 'signupRole';
export const TRAINER_ROLE = 'trainer';

export function wantsTrainerSignup(user) {
  return user?.user_metadata?.[SIGNUP_ROLE_KEY] === TRAINER_ROLE;
}

// O retorno do Google sai da página: a escolha espera no aparelho por 1 hora e é
// gravada no metadado na primeira volta (AuthContext.finishGoogleSignup).
const PENDING_ROLE_KEY = 'eafit_signup_role';
const PENDING_ROLE_TTL_MS = 60 * 60 * 1000;

export function rememberSignupRole(role) {
  try {
    if (role === TRAINER_ROLE) localStorage.setItem(PENDING_ROLE_KEY, JSON.stringify({ role, at: Date.now() }));
    else localStorage.removeItem(PENDING_ROLE_KEY);
  } catch { /* sem storage */ }
}

export function pendingSignupRole() {
  try {
    const saved = JSON.parse(localStorage.getItem(PENDING_ROLE_KEY) || 'null');
    return saved?.role === TRAINER_ROLE && Date.now() - saved.at < PENDING_ROLE_TTL_MS ? TRAINER_ROLE : null;
  } catch { return null; }
}

export function clearPendingSignupRole() {
  try { localStorage.removeItem(PENDING_ROLE_KEY); } catch { /* sem storage */ }
}
