import { decimal } from './i18n';

// CSV que o Excel em português abre sem desconfigurar: ponto e vírgula como
// separador, BOM para os acentos e CRLF. Usado pelos relatórios do personal e
// pela exportação do diário alimentar.
export const CSV_SEP = ';';

// Texto que começaria uma fórmula na planilha ganha um apóstrofo na frente.
export function csvCell(value) {
  if (value === null || value === undefined) return '';
  let s = typeof value === 'number' ? decimal(value) : String(value);
  if (typeof value === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[";\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

// columns: [{ label, get(row) }]
export function toCsv(rows, columns) {
  const lines = [columns.map(c => csvCell(c.label)).join(CSV_SEP)];
  rows.forEach(r => lines.push(columns.map(c => csvCell(c.get(r))).join(CSV_SEP)));
  return `﻿${lines.join('\r\n')}\r\n`;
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
