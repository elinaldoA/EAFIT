// Regras puras da Edge Function trainer-push (testáveis sem rede).

import { type Lang, localeOf } from './lang.ts';
import { whenLabel } from './appointmentReminders.ts';

export const MAX_RECIPIENTS = 200;

// Texto da notificação: uma linha, sem quebras, cortada com reticências.
export function previewText(body: string, max = 140): string {
  const flat = body.replace(/\s+/g, ' ').trim();
  return flat.length <= max ? flat : `${flat.slice(0, max - 1).trimEnd()}…`;
}

// Destinatários realmente permitidos: os pedidos que são alunos ATIVOS do
// personal. Sem lista pedida, todos os alunos ativos. Ids duplicados contam uma vez.
export function pickRecipients(requested: unknown, activeClientIds: string[]): string[] {
  const active = new Set(activeClientIds);
  if (!Array.isArray(requested) || requested.length === 0) return [...active].slice(0, MAX_RECIPIENTS);
  const out = new Set<string>();
  for (const id of requested) {
    if (typeof id === 'string' && active.has(id)) out.add(id);
    if (out.size >= MAX_RECIPIENTS) break;
  }
  return [...out];
}

// Títulos das notificações do personal, no idioma de quem recebe.
export function replyTitle(name: string, lang: Lang = 'pt'): string {
  return lang === 'en' ? `Reply from ${name}` : `Resposta de ${name}`;
}

export function defaultMessageTitle(lang: Lang = 'pt'): string {
  return lang === 'en' ? 'Message from your trainer' : 'Recado do seu personal';
}

// ---- textos do push do personal, montados só com o que está gravado no banco.
// Espelham os de app-react/src/lib/trainerMessages.js, trainerAppointments.js e
// trainerCharges.js.
export type Push = { title: string; body: string; tag: string };
export type MessageRow = { client_id: string; body: string; kind: string; created_at: string };
export type AppointmentRow = { client_id: string; starts_at: string; place?: string | null };
export type ChargeRow = { client_id: string; description: string; amount_cents: number; due_date: string };

export function messagePush(row: Pick<MessageRow, 'body' | 'kind'>, lang: Lang = 'pt'): Push {
  const workout = lang === 'en' ? 'New workout from your trainer' : 'Novo treino do seu personal';
  return { title: row.kind === 'treino' ? workout : defaultMessageTitle(lang), body: previewText(row.body), tag: 'trainer-message' };
}

const byStart = (a: AppointmentRow, b: AppointmentRow) => Date.parse(a.starts_at) - Date.parse(b.starts_at);

export function bookedPush(rows: AppointmentRow[], lang: Lang = 'pt'): Push {
  const [first] = [...rows].sort(byStart);
  const when = whenLabel(first.starts_at, lang);
  const place = first.place ? ` · ${first.place}` : '';
  const n = rows.length;
  if (lang === 'en') {
    return n === 1
      ? { title: 'Class scheduled', body: previewText(`${when}${place}. Confirm in the app.`), tag: 'trainer-message' }
      : { title: 'Classes booked', body: previewText(`${n} classes, every week from ${when}${place}. Confirm in the app.`), tag: 'trainer-message' };
  }
  return n === 1
    ? { title: 'Aula marcada', body: previewText(`${when}${place}. Confirme no app.`), tag: 'trainer-message' }
    : { title: 'Aulas marcadas', body: previewText(`${n} aulas, toda semana a partir de ${when}${place}. Confirme no app.`), tag: 'trainer-message' };
}

export function canceledPush(row: AppointmentRow, lang: Lang = 'pt'): Push {
  const when = whenLabel(row.starts_at, lang);
  return lang === 'en'
    ? { title: 'Class canceled', body: `The class on ${when} was canceled.`, tag: 'trainer-message' }
    : { title: 'Aula cancelada', body: `A aula de ${when} foi cancelada.`, tag: 'trainer-message' };
}

export function chargePush(rows: ChargeRow[], lang: Lang = 'pt'): Push {
  const [first] = [...rows].sort((a, b) => a.due_date.localeCompare(b.due_date));
  // Cobrança mensal: a descrição ganha " (1/n)" no banco; o aviso é um só.
  const description = rows.length > 1 ? first.description.replace(/ \(\d+\/\d+\)$/, '') : first.description;
  const money = (first.amount_cents / 100).toLocaleString(localeOf(lang), { style: 'currency', currency: 'BRL' });
  const [, month, day] = first.due_date.slice(0, 10).split('-');
  const due = lang === 'en' ? `${month}/${day}` : `${day}/${month}`;
  return lang === 'en'
    ? { title: 'New charge', body: previewText(`${description}: ${money}, due ${due}.`), tag: 'trainer-message' }
    : { title: 'Nova cobrança', body: previewText(`${description}: ${money}, vence em ${due}.`), tag: 'trainer-message' };
}
