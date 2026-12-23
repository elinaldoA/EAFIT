import { db } from './supabase';
import { t, lang } from './i18n';
import { toCsv, downloadCsv } from './csv';

// Importação de alunos por planilha (Modo Personal): o arquivo é lido aqui no
// navegador e só as linhas (nome e e-mail) vão ao servidor, que pré-visualiza e
// enfileira CONVITES (nenhum vínculo nasce sem o aceite do aluno). Banco em
// supabase/migrations/20270424010000_trainer_import_invites.sql.

export const MAX_ROWS = 200;
// Arquivo de planilha comum cabe folgado; o teto evita travar o celular.
export const MAX_FILE_BYTES = 512 * 1024;

// --- Higiene (espelha trainer_invite_clean_name/clean_email do banco e
// sanitizeInviteName da edge function; casos em trainerInviteCases.json) -------
export function cleanName(raw) {
  if (typeof raw !== 'string') return '';
  const s = raw
    .slice(0, 200)
    // eslint-disable-next-line no-control-regex -- remove controles, como o servidor
    .replace(/[\u0000-\u001f\u007f-\u009f]|\./g, ' ')
    .replace(/[<>"`\\{}|=@;:/[\]()$%&*#!?~^+]/g, '')
    .replace(/\s+/g, ' ')
    .replace(/^[-' ]+/, '');
  return s.slice(0, 60).trim();
}

const EMAIL_RE = /^[a-z0-9_]([a-z0-9._%+-]{0,62}[a-z0-9_])?@([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/;

// null quando inválido (só ASCII, como no servidor).
export function cleanEmail(raw) {
  const e = String(raw ?? '').trim().toLowerCase();
  return EMAIL_RE.test(e) && e.length <= 254 && !e.includes('..') ? e : null;
}

// --- Leitura do arquivo -----------------------------------------------------
// UTF-8 (com ou sem BOM); se não for UTF-8 válido, Windows-1252 (Excel em português).
export function decodeCsvBuffer(buffer) {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    return new TextDecoder('windows-1252').decode(buffer);
  }
}

function detectDelimiter(text) {
  const first = (text.split(/\r\n|\n|\r/).find(l => l.trim()) || '');
  const count = ch => first.split(ch).length - 1;
  const best = [';', ',', '\t'].map(d => [d, count(d)]).sort((a, b) => b[1] - a[1])[0];
  return best[1] > 0 ? best[0] : ';';
}

// Registros com aspas ("a;b", "" e quebra de linha dentro do campo).
function parseRecords(text, delim) {
  const records = [];
  let cells = [];
  let cell = '';
  let quoted = false;
  let line = 1;
  let startLine = 1;
  const endCell = () => { cells.push(cell); cell = ''; };
  const endRecord = () => { endCell(); records.push({ line: startLine, cells }); cells = []; };
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i += 1; }
      else if (ch === '"') quoted = false;
      else { if (ch === '\n') line += 1; cell += ch; }
    } else if (ch === '"' && !cell) {
      quoted = true;
    } else if (ch === delim) {
      endCell();
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i += 1;
      line += 1;
      endRecord();
      startLine = line;
    } else {
      cell += ch;
    }
  }
  if (cell || cells.length) endRecord();
  return records;
}

const plain = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z]/g, '');
const isEmailHeader = h => h.includes('mail') || h.startsWith('correio');
const isNameHeader = h => h.startsWith('nome') || h.startsWith('name') || h === 'aluno' || h === 'cliente';

// Devolve { rows:[{line,name,email}], ignoredColumns:[], error? }.
// error: 'empty' | 'no_header' | 'too_many_rows' (com `count`).
export function parseImportCsv(text) {
  const clean = String(text ?? '').replace(/^﻿/, '');
  const records = parseRecords(clean, detectDelimiter(clean)).filter(r => r.cells.some(c => c.trim()));
  if (!records.length) return { rows: [], ignoredColumns: [], error: 'empty' };

  const [header, ...data] = records;
  const keys = header.cells.map(plain);
  const emailIdx = keys.findIndex(isEmailHeader);
  const nameIdx = keys.findIndex((h, i) => i !== emailIdx && isNameHeader(h));
  if (emailIdx < 0) return { rows: [], ignoredColumns: [], error: 'no_header' };

  const ignoredColumns = header.cells
    .map((c, i) => ({ label: c.trim(), i }))
    .filter(c => c.label && c.i !== emailIdx && c.i !== nameIdx)
    .map(c => c.label.slice(0, 40));

  if (!data.length) return { rows: [], ignoredColumns, error: 'empty' };
  if (data.length > MAX_ROWS) return { rows: [], ignoredColumns, error: 'too_many_rows', count: data.length };

  const rows = data.map(r => ({
    line: r.line,
    name: cleanName(nameIdx >= 0 ? r.cells[nameIdx] : ''),
    email: String(r.cells[emailIdx] ?? '').trim().slice(0, 320),
  }));
  return { rows, ignoredColumns };
}

export async function readImportFile(file) {
  if (file.size > MAX_FILE_BYTES) return { rows: [], ignoredColumns: [], error: 'file_too_big' };
  return parseImportCsv(decodeCsvBuffer(await file.arrayBuffer()));
}

// --- Modelo e relatório (CSV com proteção contra fórmula de planilha: csvCell) ---
export const templateCsv = () => toCsv([], [
  { label: 'Nome', get: () => '' },
  { label: 'E-mail', get: () => '' },
]);

export function downloadTemplate() {
  downloadCsv(templateCsv(), 'eafit-modelo-importacao-alunos.csv');
}

export const STATUS_LABEL = {
  ok: () => t('Pronto para convidar'),
  invalid_email: () => t('E-mail inválido'),
  duplicate_in_file: () => t('Repetido no arquivo'),
  already_client: () => t('Já é seu aluno'),
  already_invited: () => t('Já recebeu convite seu'),
  over_limit: () => t('Passa do limite de hoje'),
};
export const statusLabel = s => (STATUS_LABEL[s] ? STATUS_LABEL[s]() : t('Não foi possível validar'));

export function problemsCsv(rows) {
  const problems = rows.filter(r => r.status !== 'ok');
  return toCsv(problems, [
    { label: t('Linha'), get: r => r.line },
    { label: t('Nome'), get: r => r.name },
    { label: t('E-mail'), get: r => r.email },
    { label: t('Problema'), get: r => statusLabel(r.status) },
  ]);
}

export function downloadProblems(rows) {
  downloadCsv(problemsCsv(rows), 'eafit-importacao-linhas-com-problema.csv');
}

// --- Erros ------------------------------------------------------------------
export function friendlyImportError(err) {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return t('Sem internet. A importação precisa de conexão: tente de novo quando voltar.');
  const msg = String(err?.message || '');
  const code = ['not_authenticated', 'not_authorized', 'email_not_confirmed', 'import_blocked', 'empty', 'too_many_rows', 'consent_required', 'rate_limited', 'invalid_lang']
    .find(c => msg.includes(c));
  const map = {
    not_authenticated: () => t('Entre na sua conta para importar alunos.'),
    not_authorized: () => t('A importação de alunos está disponível só para personais aprovados.'),
    email_not_confirmed: () => t('Confirme o seu e-mail para importar alunos.'),
    import_blocked: () => t('A importação está bloqueada porque vários convidados disseram não conhecer você. Fale com o suporte do EAFIT.'),
    empty: () => t('Nenhuma linha para importar.'),
    too_many_rows: () => t('O arquivo passa de {n} linhas. Divida em arquivos menores.', { n: MAX_ROWS }),
    consent_required: () => t('Marque o aceite para continuar. Se já marcou, atualize o app.'),
    rate_limited: () => t('Você passou do limite de convites de hoje. Tire linhas do arquivo ou tente amanhã.'),
    invalid_lang: () => t('Escolha o idioma do e-mail.'),
  };
  return code ? map[code]() : t('Não foi possível concluir. Tente de novo.');
}

export const importFileError = (error, count) => ({
  empty: () => t('Não encontrei alunos no arquivo. Confira se há linhas abaixo do cabeçalho.'),
  no_header: () => t('Não encontrei a coluna de e-mail. A primeira linha precisa ter os títulos Nome e E-mail.'),
  too_many_rows: () => t('O arquivo tem {count} linhas e o limite é {n}. Divida em arquivos menores.', { count, n: MAX_ROWS }),
  file_too_big: () => t('O arquivo é grande demais. Use uma planilha só com nome e e-mail.'),
}[error]?.() || t('Não foi possível ler o arquivo.'));

// --- RPCs -------------------------------------------------------------------
async function rpc(name, args) {
  const { data, error } = await db.rpc(name, args);
  if (error) throw error;
  return data;
}

export const fetchImportLimits = () => rpc('trainer_import_limits');
export const previewImport = rows => rpc('trainer_import_preview', { p_rows: rows });
export const confirmImport = (rows, consentVersion, language = lang) =>
  rpc('trainer_import_confirm', { p_rows: rows, p_consent_version: consentVersion, p_lang: language === 'en' ? 'en' : 'pt' });
export const cancelInvites = ids => rpc('trainer_import_cancel', { p_ids: ids });

export async function fetchImportInvites(limit = 300) {
  const data = await rpc('trainer_import_list', { p_limit: limit });
  return (data || []).map(r => ({
    id: r.iv_id, name: r.iv_name || '', hint: r.iv_hint || '', status: r.iv_status,
    created: r.iv_created, sent: r.iv_sent, expires: r.iv_expires,
  }));
}

export const OPEN_STATUSES = ['queued', 'sending', 'sent'];
export const INVITE_STATUS_LABEL = {
  queued: () => t('Na fila'),
  sending: () => t('Enviando'),
  sent: () => t('Enviado'),
  accepted: () => t('Aceitou'),
  opted_out: () => t('Pediu para não receber'),
  cancelled: () => t('Cancelado'),
  skipped: () => t('Não enviado'),
  failed: () => t('Falhou'),
  expired: () => t('Venceu'),
};
export const inviteStatusLabel = s => (INVITE_STATUS_LABEL[s] ? INVITE_STATUS_LABEL[s]() : s);

// Descadastro público (?convite-descadastro=<código>): sem login. O link do
// e-mail só abre o app; quem confirma é a pessoa, aqui.
const OPTOUT_PARAM = 'convite-descadastro';

export function takeInviteOptoutToken(win = window) {
  const url = new URL(win.location.href);
  const token = url.searchParams.get(OPTOUT_PARAM);
  if (!token) return null;
  url.searchParams.delete(OPTOUT_PARAM);
  win.history.replaceState(win.history.state, '', url.pathname + url.search + url.hash);
  return token;
}

// reason: 'optout' (não quero receber) | 'unknown' (não conheço este personal).
export async function sendInviteOptout(token, reason) {
  try {
    const { data, error } = await db.functions.invoke('trainer-invite-optout', {
      body: { token, reason: reason === 'unknown' ? 'unknown' : 'optout' },
    });
    return !error && !data?.error;
  } catch {
    return false;
  }
}
