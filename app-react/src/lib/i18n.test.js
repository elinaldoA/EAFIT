import { describe, it, expect, vi, afterEach } from 'vitest';
import en from '../i18n/en';
import { t, decimal } from './i18n';

// Guarda: todo t('...') literal no código precisa ter tradução em en, e os
// {placeholders} têm que bater. Evita texto em português vazando no inglês.
const sources = import.meta.glob(['../**/*.{js,jsx}', '!../**/*.test.*', '!../i18n/**'], { query: '?raw', import: 'default', eager: true });

const CALL = /\bt\(\s*(?:'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)"|`((?:[^`\\$]|\\.)*)`)/g;
const unescape = s => s.replace(/\\(['"`\\])/g, '$1').replace(/\\n/g, '\n');
const holders = s => [...s.matchAll(/\{(\w+)\}/g)].map(m => m[1]).sort().join(',');

const used = new Map();
for (const [file, src] of Object.entries(sources)) {
  for (const m of src.matchAll(CALL)) {
    const key = unescape(m[1] ?? m[2] ?? m[3]);
    if (!used.has(key)) used.set(key, file);
  }
}

describe('i18n', () => {
  it('t devolve o próprio texto quando não há tradução e interpola placeholders', () => {
    expect(t('Texto sem tradução')).toBe('Texto sem tradução');
    expect(t('Olá {nome}', { nome: 'Ana' })).toBe('Olá Ana');
  });

  it('todo texto usado em t() tem tradução em inglês', () => {
    const missing = [...used].filter(([key]) => !(key in en)).map(([key, file]) => `${file}: ${key}`);
    expect(missing).toEqual([]);
  });

  it('placeholders das traduções batem com os do original', () => {
    const bad = Object.entries(en).filter(([k, v]) => holders(k) !== holders(v)).map(([k]) => k);
    expect(bad).toEqual([]);
  });
});

describe('idioma inglês', () => {
  afterEach(() => { localStorage.clear(); vi.resetModules(); });

  it('traduz, interpola e ajusta o locale quando app_lang=en', async () => {
    localStorage.setItem('app_lang', 'en');
    vi.resetModules();
    const i18n = await import('./i18n');
    expect(i18n.lang).toBe('en');
    expect(i18n.locale).toBe('en-US');
    expect(i18n.t('Treino')).toBe('Workout');
    expect(i18n.t('Série {n}', { n: 2 })).toBe('Set 2');
    expect(i18n.t('Texto sem tradução')).toBe('Texto sem tradução');
  });

  it('padrão é português', async () => {
    vi.resetModules();
    const i18n = await import('./i18n');
    expect(i18n.lang).toBe('pt');
    expect(i18n.t('Treino')).toBe('Treino');
  });

  it('nomes de dia traduzem só na exibição', async () => {
    localStorage.setItem('app_lang', 'en');
    vi.resetModules();
    const { t } = await import('./i18n');
    expect(t('Segunda')).toBe('Monday');
  });
});

describe('plurais', () => {
  it('um no singular, o resto (inclusive zero) no plural', async () => {
    const i18n = await import('./i18n');
    expect([0, 1, 2].map(i18n.nAlunos)).toEqual(['0 alunos', '1 aluno', '2 alunos']);
    expect([1, 3].map(i18n.nTreinos)).toEqual(['1 treino', '3 treinos']);
    expect(['1', '1,00', '1,50'].map(i18n.nQuilometros)).toEqual(['1 quilômetro', '1 quilômetro', '1,50 quilômetros']);
  });

  it('nenhum texto da interface usa "(s)" no lugar do plural', () => {
    const hits = [...used.keys()].filter(key => /\p{L}\((s|es|ns|is)\)/u.test(key) && !key.includes('http(s)'));
    expect(hits).toEqual([]);
  });
});

describe('decimal', () => {
  it('vírgula em português, ponto em inglês', () => {
    expect(decimal(24.7, 'pt')).toBe('24,7');
    expect(decimal('2.8', 'en')).toBe('2.8');
    expect(decimal(80)).toBe('80');
  });

  // Número mostrado na tela passa por decimal(): "BMI 24,7" no inglês era vírgula fixa no código.
  it('ninguém troca o ponto por vírgula na mão fora dos casos de propósito', () => {
    const allowed = [
      './i18n.js',
      './coach.js', // fala do coach é só em português ("quarenta e dois vírgula cinco")
      '../trainer/ClientGoals.jsx', '../trainer/ClientProfileEdit.jsx', // valor de campo, lido de volta pelo formulário
      './trainerTools.js', // valor preenchido no campo da cobrança, lido de volta por parseMoney
    ];
    const hits = Object.entries(sources).filter(([file, src]) => src.includes(".replace('.', ',')") && !allowed.includes(file)).map(([file]) => file);
    expect(hits).toEqual([]);
  });
});
