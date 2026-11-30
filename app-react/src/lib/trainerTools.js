import { addDays } from './pause';
import { parseLocalDate, toDateStr } from './utils';
import { clientAttention } from './trainer';
import { adherence, planStatus } from './trainerRoster';
import { chargeState, METHOD_LABEL } from './trainerCharges';
import { t, locale, decimal } from './i18n';

// Ferramentas do personal que só calculam em cima do que o app já carregou
// (alunos, cobranças, aulas): aulas semanais, CSV da carteira e do financeiro,
// receita por mês, aviso de mensalidade acabando e agenda em .ics. Nada aqui
// fala com o servidor.

// ---- Aula recorrente --------------------------------------------------------
export const MAX_SERIES_WEEKS = 12;
export const SERIES_CHOICES = [2, 4, 6, 8, 12];

// Mesmo dia da semana e mesma hora local, uma vez por semana: ISO de cada aula.
// Soma 7 dias no calendário (não 7×24 h), então a hora não anda na troca do horário de verão.
export function recurringStarts(startsIso, weeks) {
  const first = new Date(startsIso);
  if (Number.isNaN(first.getTime())) return [];
  const n = Math.min(MAX_SERIES_WEEKS, Math.max(1, Math.floor(Number(weeks) || 1)));
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(first);
    d.setDate(d.getDate() + 7 * i);
    return d.toISOString();
  });
}

// ---- CSV --------------------------------------------------------------------
// Ponto e vírgula e BOM: é o que o Excel em português abre sem desconfigurar os acentos.
export const CSV_SEP = ';';

// Texto que começaria uma fórmula na planilha ganha um apóstrofo na frente.
function csvCell(value) {
  if (value === null || value === undefined) return '';
  let s = typeof value === 'number' ? decimal(value) : String(value);
  if (typeof value === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[";\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

// columns: [{ label, get(row) }]
export function toCsv(rows, columns) {
  const lines = [columns.map(c => csvCell(c.label)).join(CSV_SEP)];
  rows.forEach(r => lines.push(columns.map(c => csvCell(c.get(r))).join(CSV_SEP)));
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

const dateOnly = v => (v ? String(v).slice(0, 10) : '');

export function rosterCsv(roster, today) {
  return toCsv(roster, [
    { label: t('Nome'), get: c => c.name },
    { label: t('E-mail'), get: c => c.email },
    { label: t('Aluno desde'), get: c => dateOnly(c.since) },
    { label: t('Último treino'), get: c => dateOnly(c.last_day) },
    { label: t('Situação'), get: c => clientAttention(c, today).label },
    { label: t('Treinos em 7 dias'), get: c => c.days7 ?? 0 },
    { label: t('Treinos em 30 dias'), get: c => c.days30 ?? 0 },
    { label: t('Aderência (%)'), get: c => adherence(c) },
    { label: t('Plano'), get: c => c.planName },
    { label: t('Plano vence em'), get: c => dateOnly(c.planEnd) },
    { label: t('Situação do plano'), get: c => (c.legacy ? '' : planStatus(c, today).label) },
    { label: t('Etiquetas'), get: c => (c.tags || []).join(', ') },
    { label: t('Em pausa'), get: c => (c.paused ? t('sim') : t('não')) },
  ]);
}

const cents = c => (c.amount ?? 0) / 100;

export function chargesCsv(charges, today) {
  const sorted = [...charges].sort((a, b) => String(b.due).localeCompare(String(a.due)));
  return toCsv(sorted, [
    { label: t('Aluno'), get: c => c.name },
    { label: t('Descrição'), get: c => c.description },
    { label: t('Valor (R$)'), get: c => decimal(cents(c).toFixed(2)) },
    { label: t('Vencimento'), get: c => dateOnly(c.due) },
    { label: t('Situação'), get: c => ({ open: t('A vencer'), today: t('Vence hoje'), overdue: t('Em atraso'), paid: t('Pago'), cancelled: t('Cancelada') })[chargeState(c, today)] },
    { label: t('Pago em'), get: c => dateOnly(c.paidAt) },
    { label: t('Forma'), get: c => (c.paidAt ? METHOD_LABEL[c.method] || c.method || '' : '') },
    { label: t('Observação'), get: c => c.note },
  ]);
}

export function downloadCsv(csv, fileName) {
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

export const csvFileName = (kind, today) => `eafit-${kind}-${today}.csv`;

// ---- Receita por mês --------------------------------------------------------
const monthOf = iso => String(iso).slice(0, 7);

function localMonthOf(iso) {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function shiftMonth(ym, delta) {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

// Recebido (pelo dia do pagamento) e previsto (cobranças abertas, pelo vencimento)
// de `before` meses atrás até `ahead` meses à frente. Atraso entra no mês do vencimento.
// -> [{ month: '2026-11', received, expected, overdue, current }] em centavos, do mais antigo ao mais novo.
export function revenueByMonth(charges, today, { before = 5, ahead = 2 } = {}) {
  const nowMonth = monthOf(today);
  const months = Array.from({ length: before + ahead + 1 }, (_, i) => shiftMonth(nowMonth, i - before));
  const out = new Map(months.map(m => [m, { month: m, received: 0, expected: 0, overdue: 0, current: m === nowMonth }]));
  for (const c of charges) {
    const st = chargeState(c, today);
    if (st === 'cancelled') continue;
    if (st === 'paid') {
      const e = c.paidAt && out.get(localMonthOf(c.paidAt));
      if (e) e.received += c.amount;
    } else {
      const e = out.get(monthOf(c.due));
      if (e) { if (st === 'overdue') e.overdue += c.amount; else e.expected += c.amount; }
    }
  }
  return months.map(m => out.get(m));
}

export function monthLabel(ym) {
  const [y, m] = ym.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString(locale, { month: 'short' }).replace('.', '');
}

// ---- Mensalidade acabando ---------------------------------------------------
export const RENEWAL_WINDOW_DAYS = 7;
export const MIN_SERIES_CHARGES = 2; // uma cobrança avulsa não é contrato

// clientId -> { due, daysLeft, description, amount }: a última cobrança do aluno
// vence em até 7 dias (ou já passou e foi paga) e não há nenhuma depois. Quem está
// com pagamento em atraso fica de fora: já está na fila pelo atraso.
export function renewalByClient(charges, today) {
  const byClient = new Map();
  for (const c of charges) {
    if (c.status === 'cancelled') continue;
    (byClient.get(c.clientId) || byClient.set(c.clientId, []).get(c.clientId)).push(c);
  }
  const limit = addDays(today, RENEWAL_WINDOW_DAYS);
  const out = {};
  for (const [clientId, list] of byClient) {
    if (list.length < MIN_SERIES_CHARGES) continue;
    if (list.some(c => chargeState(c, today) === 'overdue')) continue;
    const last = list.reduce((a, b) => (String(b.due) > String(a.due) ? b : a));
    const due = dateOnly(last.due);
    if (due > limit) continue;
    out[clientId] = {
      due, daysLeft: Math.round((parseLocalDate(due) - parseLocalDate(today)) / 86400000),
      description: last.description, amount: last.amount,
    };
  }
  return out;
}

const MONTH_CHOICES = [1, 2, 3, 4, 5, 6, 12];

// Rascunho da próxima cobrança, a partir da última: mesma descrição e valor,
// vencendo um mês depois, repetindo pelo mesmo número de meses da série anterior.
export function nextChargeDraft(charges) {
  const live = charges.filter(c => c.status !== 'cancelled');
  if (!live.length) return null;
  const last = live.reduce((a, b) => (String(b.due) > String(a.due) ? b : a));
  const d = parseLocalDate(dateOnly(last.due));
  const day = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + 1);
  const lastDayOfMonth = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(day, lastDayOfMonth)); // 31/01 -> 28/02, não 03/03
  const same = live.filter(c => c.description === last.description && c.amount === last.amount).length;
  return {
    description: last.description,
    amount: (last.amount / 100).toFixed(2).replace('.', ','), // campo de valor: parseMoney lê vírgula decimal
    due: toDateStr(d),
    months: MONTH_CHOICES.find(n => n >= same) || 12,
  };
}

// ---- Agenda em .ics ---------------------------------------------------------
const icsStamp = d => `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}${String(d.getUTCDate()).padStart(2, '0')}T${String(d.getUTCHours()).padStart(2, '0')}${String(d.getUTCMinutes()).padStart(2, '0')}${String(d.getUTCSeconds()).padStart(2, '0')}Z`;

export function escapeIcsText(text) {
  return String(text ?? '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

function fold(line) {
  if (line.length <= 75) return line;
  const parts = [line.slice(0, 75)];
  for (let i = 75; i < line.length; i += 74) parts.push(` ${line.slice(i, i + 74)}`);
  return parts.join('\r\n');
}

// rows: aulas ({ id, name, starts, duration, place, note, status }). Só as que seguem de pé.
export function appointmentsIcs(rows, stamp = new Date()) {
  const live = rows.filter(a => ['pending', 'confirmed'].includes(a.status));
  if (!live.length) return null;
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//EAFIT//Agenda do personal//PT-BR', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:EAFIT — Aulas'];
  for (const a of live) {
    const start = new Date(a.starts);
    const end = new Date(start.getTime() + (a.duration || 60) * 60_000);
    const status = a.status === 'confirmed' ? t('Confirmada') : t('Aguardando confirmação');
    lines.push(
      'BEGIN:VEVENT',
      `UID:eafit-aula-${a.id}@eafit.com.br`,
      `DTSTAMP:${icsStamp(stamp)}`,
      `DTSTART:${icsStamp(start)}`,
      `DTEND:${icsStamp(end)}`,
      `SUMMARY:${escapeIcsText(`🏋️ ${a.name}`)}`,
      ...(a.place ? [`LOCATION:${escapeIcsText(a.place)}`] : []),
      `DESCRIPTION:${escapeIcsText([status, a.note].filter(Boolean).join('\n'))}`,
      `STATUS:${a.status === 'confirmed' ? 'CONFIRMED' : 'TENTATIVE'}`,
      'END:VEVENT',
    );
  }
  lines.push('END:VCALENDAR');
  return `${lines.map(fold).join('\r\n')}\r\n`;
}

export function downloadIcs(ics, fileName = 'eafit-aulas.ics') {
  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
