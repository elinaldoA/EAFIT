function escapeCell(value) {
  let str = value === null || value === undefined ? '' : String(value);
  // Texto digitado pelo usuário não pode virar fórmula na planilha, nem depois
  // de um ";" (separador do Excel em português). Números passam intactos.
  if (typeof value === 'string' && !/^[+-]?\d+([.,]\d+)?$/.test(str)) {
    str = str.replace(/(^|[;,\t\r\n])(\s*[=+\-@])/g, "$1'$2");
  }
  return /[",;\t\r\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
}

export function toCsv(rows, columns) {
  const header = columns.map(c => escapeCell(c.label)).join(',');
  const lines = rows.map(row => columns.map(c => escapeCell(row[c.key])).join(','));
  return [header, ...lines].join('\n');
}

export function downloadCsv(filename, csvString) {
  const blob = new Blob([csvString], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
