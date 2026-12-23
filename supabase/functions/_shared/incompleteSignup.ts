// E-mails para cadastro incompleto (send-incomplete-signup-emails): quem criou
// a conta e parou antes de usar o app recebe até 3 lembretes para concluir.
//
// Dois jeitos de ficar pelo caminho:
//  * 'confirm': nunca confirmou o e-mail (sem isso não consegue nem entrar);
//  * 'profile': confirmou, mas não terminou o onboarding (sem peso no perfil,
//    mesma regra do app: App.jsx, needsOnboarding).
//
// Os lembretes saem a partir do 1º, 3º e 7º dia da conta, no máximo 1 a cada 2
// dias e só enquanto a conta tem até 30 dias (depois disso o endereço
// provavelmente não é lido ou nem existe, e bounce prejudica o Gmail). Cada
// envio fica registrado em incomplete_signup_emails; isso evita repetir o passo
// e também faz o primeiro disparo alcançar as contas que já estavam paradas.
//
// Push (complemento, só para quem tem aparelho cadastrado): no 'profile', nos 2
// primeiros passos, respeitando o nível da central de notificações e o horário
// silencioso. Quem não confirmou o e-mail não entra no app, então não tem push.
// O 3º passo (último aviso) sai só por e-mail. O push não substitui o e-mail e
// não depende da preferência de e-mail (são canais com opt-out separados).
import { isQuietHour, type Quiet } from './quietHours.ts';
import { levelAllows, type NotifyLevel } from './notifyLevel.ts';

export const INCOMPLETE_STEP_DAYS = [1, 3, 7] as const;
export const INCOMPLETE_MIN_GAP_DAYS = 2;
export const INCOMPLETE_MAX_AGE_DAYS = 30;

export type IncompleteKind = 'confirm' | 'profile';
export type IncompleteStep = 1 | 2 | 3;
export type SentStep = { step: number; sentDate: string };

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000);
}

// Qual cadastro está incompleto, ou null se está tudo certo. Sem peso = sem onboarding.
export function incompleteKind(user: { confirmed: boolean; meta: Record<string, unknown> }): IncompleteKind | null {
  if (!user.confirmed) return 'confirm';
  const peso = user.meta.peso;
  return peso === undefined || peso === null || peso === '' ? 'profile' : null;
}

// Passo que sai hoje para uma conta criada em `createdDate` (YYYY-MM-DD,
// Brasília), dado o que já foi enviado a ela, ou null.
export function incompleteStepFor(createdDate: string, today: string, sent: SentStep[]): IncompleteStep | null {
  const age = daysBetween(createdDate, today);
  if (age > INCOMPLETE_MAX_AGE_DAYS) return null;
  const last = sent.reduce<SentStep | null>((best, s) => (!best || s.step > best.step ? s : best), null);
  const next = (last ? last.step : 0) + 1;
  if (next > INCOMPLETE_STEP_DAYS.length) return null;
  if (age < INCOMPLETE_STEP_DAYS[next - 1]) return null;
  if (last && daysBetween(last.sentDate, today) < INCOMPLETE_MIN_GAP_DAYS) return null;
  return next as IncompleteStep;
}

// Push só para quem já entrou no app (kind 'profile') e só nos 2 primeiros passos.
export function incompletePushWanted(kind: IncompleteKind, step: IncompleteStep): boolean {
  return kind === 'profile' && step <= 2;
}

// Mesma convenção de trainerRequestAlerts.userPushDecision: 'quiet' = tenta de novo
// amanhã (o passo só é registrado se algum canal entregou); 'skip' = o nível da
// central não permite. 'notifyEngagement' é a chave dos avisos automáticos de
// incentivo (permitida também no nível 'basic').
export function incompletePushDecision(
  level: NotifyLevel | undefined, quiet: Quiet | null | undefined, hour: number,
): 'send' | 'quiet' | 'skip' {
  if (!levelAllows(level, 'notifyEngagement')) return 'skip';
  if (isQuietHour(quiet, hour)) return 'quiet';
  return 'send';
}

// Texto do push: sem dado de saúde, sem promessa de resultado, sem "grátis".
export function incompletePushText(lang: 'pt' | 'en', step: 1 | 2, name?: string): { title: string; body: string } {
  const withName = (rest: string) => (name ? `${name}, ${rest}` : rest.charAt(0).toUpperCase() + rest.slice(1));
  if (lang === 'en') {
    return step === 1
      ? { title: 'Your EAFIT plan is almost ready', body: withName('answer a few quick questions and the app builds your plan.') }
      : { title: 'Your plan is waiting', body: withName('it takes about a minute to finish your profile.') };
  }
  return step === 1
    ? { title: 'Seu plano no EAFIT está quase pronto', body: withName('responda a poucas perguntas e o app monta o seu plano.') }
    : { title: 'Seu plano está esperando', body: withName('leva cerca de 1 minuto para concluir o seu perfil.') };
}
