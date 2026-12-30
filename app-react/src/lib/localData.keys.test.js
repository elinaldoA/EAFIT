import { describe, it, expect } from 'vitest';
import { classifyKey } from './localData';

// Varre o código atrás de tudo que grava no localStorage e exige que a chave
// esteja em uma das listas de lib/localData.js (o que acontece com ela na saída).
const files = Object.fromEntries(Object.entries(
  import.meta.glob(['../**/*.{js,jsx}', '!../**/*.test.{js,jsx}', '!../test/**'], { query: '?raw', import: 'default', eager: true }),
).map(([path, code]) => [new URL(path, 'file:///src/lib/').pathname, code]));

// Gravações de uma variável que só repete uma chave lida antes (nada novo).
const COPIES = ['/src/hooks/useWorkoutReset.js|k', '/src/lib/localData.js|key', '/src/lib/localData.js|next'];
// Chaves montadas dentro da própria função.
const LOCAL = {
  '/src/lib/pageVisits.js|key': 'eafit_visit_x',
  '/src/modules/corrida/runPrefs.js|key': null, // recebe as constantes *_KEY do mesmo arquivo, conferidas abaixo
};

function importedFrom(file, name) {
  const match = [...files[file].matchAll(/import\s*\{([^}]*)\}\s*from\s*'(\.[^']+)'/g)]
    .find(m => m[1].split(',').map(s => s.trim()).includes(name));
  if (!match) return null;
  const base = new URL(match[2], `file://${file}`).pathname;
  return [base, `${base}.js`, `${base}.jsx`].find(p => files[p]);
}

// Começo fixo da chave escrita por `expr`; null quando não dá para saber.
function resolve(expr, file, at = Infinity, depth = 0) {
  const e = expr.trim();
  if (depth > 5) return null;
  const wrapped = /^userKey\((.*)\)$/.exec(e);
  if (wrapped) return resolve(wrapped[1], file, at, depth + 1);
  if (/^['"]/.test(e)) return e.slice(1, -1);
  if (e.startsWith('`')) {
    const [head, rest] = [e.slice(1, -1).split('${')[0], e.slice(1, -1)];
    if (head) return head;
    const first = /^\$\{(\w+)\}([^$]*)/.exec(rest);
    const value = first && resolve(first[1], file, at, depth + 1);
    return value == null ? null : value + first[2];
  }
  const name = /^(\w+)(\(.*)?$/.exec(e)?.[1];
  if (!name) return null;
  const code = files[file];
  // Variável repetida no arquivo: vale a última definida antes da gravação.
  const local = [...code.slice(0, at).matchAll(new RegExp(`const ${name} = (['\`][^\\n]*?['\`]);`, 'g'))].pop();
  if (local) return resolve(local[1], file, local.index, depth + 1);
  const found = new RegExp(`const ${name} = (?:\\([^)]*\\)|\\w+) => ([^\\n]+?);`).exec(code)
    || new RegExp(`function ${name}\\([^)]*\\) \\{\\s*return ([^\\n]+?);`).exec(code)
    || new RegExp(`const ${name} = (['\`][^\\n]*?['\`]);`).exec(code);
  if (found) return resolve(found[1], file, at, depth + 1);
  const from = importedFrom(file, name);
  return from ? resolve(e, from, Infinity, depth + 1) : null;
}

const writes = Object.entries(files).flatMap(([file, code]) =>
  [...code.matchAll(/(?:\blocalStorage|\bstorage)\??\.setItem\(\s*(`[^`]*`|[^,]+),/g)].map(m => [file, m[1].trim(), m.index]));

describe('chaves do localStorage', () => {
  it('a varredura encontra as gravações', () => {
    expect(writes.length).toBeGreaterThan(100);
  });

  it('toda chave gravada está em uma lista de lib/localData.js', () => {
    const problems = [];
    for (const [file, expr, at] of writes) {
      const id = `${file}|${expr}`;
      if (COPIES.includes(id) || LOCAL[id] === null) continue;
      const key = LOCAL[id] ?? resolve(expr, file, at);
      if (key == null) problems.push(`${id}: não deu para saber a chave`);
      else if (!classifyKey(key)) problems.push(`${id}: "${key}" fora das listas`);
    }
    expect(problems).toEqual([]);
  });

  it('as preferências de corrida também estão nas listas', () => {
    const keys = [...files['/src/modules/corrida/runPrefs.js'].matchAll(/_KEY = '([^']+)'/g)].map(m => m[1]);
    expect(keys.length).toBeGreaterThan(0);
    expect(keys.filter(k => !classifyKey(k))).toEqual([]);
  });

  it('chave nova desconhecida não passa', () => {
    expect(classifyKey('peso_novo_2026-01-01')).toBeNull();
  });
});
