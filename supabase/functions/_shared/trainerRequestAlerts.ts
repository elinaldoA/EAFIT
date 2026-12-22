// Lógica pura dos avisos de pedido de personal (usada por send-admin-digest), testável
// sem rede/banco. Dados vêm de trainer_request_alert_candidates()
// (supabase/migrations/20270418010000_trainer_request_alerts.sql).
// Privacidade: nada de nome, CREF, e-mail ou motivo nos avisos (nem nos logs).
import type { EmailContent } from './emailLayout.ts';
import type { Lang } from './lang.ts';
import { isQuietHour, type Quiet } from './quietHours.ts';
import { levelAllows, type NotifyLevel } from './notifyLevel.ts';
import { ADMIN_URL } from './adminDigest.ts';

export type TrainerRequestCandidate = {
  rc_target: string; rc_id: string; rc_created_at: string; rc_user_id: string | null; rc_status: string;
};

// Painel: Pessoas → Verificação de CREF.
export const TRAINER_REQUESTS_URL = `${ADMIN_URL}#/verificacao-cref`;
export const ADMIN_PUSH_TAG = 'admin-trainer-requests';
export const ADMIN_EMAIL_SUBJECT = 'EAFIT · pedidos de personal aguardando verificação';

// Separa os candidatos: ids de pedidos novos (aviso aos admins) e decididos (aviso ao usuário).
export function splitCandidates(rows: TrainerRequestCandidate[] | null | undefined): {
  adminIds: string[]; userRows: { id: string; userId: string; status: string }[];
} {
  const adminIds: string[] = [];
  const userRows: { id: string; userId: string; status: string }[] = [];
  for (const r of rows || []) {
    if (r.rc_target === 'admin' && r.rc_status === 'pendente') adminIds.push(r.rc_id);
    else if (r.rc_target === 'user' && r.rc_user_id && (r.rc_status === 'aprovado' || r.rc_status === 'recusado')) {
      userRows.push({ id: r.rc_id, userId: r.rc_user_id, status: r.rc_status });
    }
  }
  return { adminIds, userRows };
}

// Assunto fixo; só a contagem e o link.
export function adminRequestsEmail(count: number): EmailContent {
  const text = count === 1
    ? '1 pedido de acesso de personal aguarda verificação de CREF.'
    : `${count} pedidos de acesso de personal aguardam verificação de CREF.`;
  return {
    subject: ADMIN_EMAIL_SUBJECT,
    preheader: text,
    eyebrow: 'Alerta da equipe',
    heading: 'Pedidos de personal',
    paragraphs: [text],
    cta: { label: 'Abrir verificação de CREF', url: TRAINER_REQUESTS_URL },
    reason: 'Você recebe este e-mail por ser admin do EAFIT com acesso a Pessoas. Desligue os alertas em Sistema → Relatórios e alertas.',
  };
}

export function adminRequestsPush(count: number) {
  return {
    title: '🧑‍🏫 Pedidos de personal',
    body: count === 1 ? '1 pedido aguarda verificação de CREF.' : `${count} pedidos aguardam verificação de CREF.`,
    tag: ADMIN_PUSH_TAG,
    url: TRAINER_REQUESTS_URL,
  };
}

// Push genérico ao usuário: o resultado e o motivo ficam no sino do app.
export function userDecidedPush(lang: Lang, requestId: string) {
  return {
    title: lang === 'en' ? 'Your trainer request was reviewed' : 'Seu pedido de personal foi analisado',
    body: lang === 'en' ? 'Open EAFIT to see the result.' : 'Abra o EAFIT para ver o resultado.',
    tag: `trainer-request-${requestId}`,
  };
}

// O push ao usuário respeita o nível da central (basic e none não recebem este aviso)
// e o horário silencioso. 'quiet' = tentar de novo na próxima hora; 'skip' = não envia
// (fica só no sino); 'send' = envia.
export function userPushDecision(
  level: NotifyLevel | undefined, quiet: Quiet | null | undefined, hour: number,
): 'send' | 'quiet' | 'skip' {
  if (!levelAllows(level, 'notifyTrainerRequest')) return 'skip';
  if (isQuietHour(quiet, hour)) return 'quiet';
  return 'send';
}
