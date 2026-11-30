import { MICRO_KEYS } from '../data/tacoMicros';
import { t } from './i18n';

// Minerais e vitaminas dos alimentos da tabela TACO. Cada registro do diário pode trazer
// `micros`: { ca, fe, mg, k, zn, p, c, a } já na quantidade registrada; chave ausente = a
// tabela não analisou esse nutriente (desconhecido, não zero).
export { MICRO_KEYS };

export const MICRO_INFO = {
  ca: { label: () => t('Cálcio'), unit: 'mg' },
  fe: { label: () => t('Ferro'), unit: 'mg' },
  mg: { label: () => t('Magnésio'), unit: 'mg' },
  k: { label: () => t('Potássio'), unit: 'mg' },
  zn: { label: () => t('Zinco'), unit: 'mg' },
  p: { label: () => t('Fósforo'), unit: 'mg' },
  c: { label: () => t('Vitamina C'), unit: 'mg' },
  a: { label: () => t('Vitamina A'), unit: 'µg' },
};

const round = (v, d = 1) => { const p = 10 ** d; return Math.round(v * p) / p; };

// Multiplica pela razão de gramas (ou porções).
export function scaleMicros(micros, k) {
  if (!micros || typeof micros !== 'object') return undefined;
  const out = {};
  for (const key of MICRO_KEYS) if (Number.isFinite(micros[key])) out[key] = round(micros[key] * k);
  return Object.keys(out).length ? out : undefined;
}

// O que vai para a conta ou o banco: só as chaves conhecidas, números finitos e não negativos.
export function cleanMicros(micros) {
  if (!micros || typeof micros !== 'object') return null;
  const out = {};
  for (const key of MICRO_KEYS) {
    const n = Number(micros[key]);
    if (micros[key] != null && micros[key] !== '' && Number.isFinite(n) && n >= 0) out[key] = round(Math.min(n, 100000));
  }
  return Object.keys(out).length ? out : null;
}

// Soma do dia, só dos registros que trazem micronutrientes: { totals, covered, count }.
// `covered`: registros com algum dado; `count`: todos (o resto é "sem dado", não zero).
export function dayMicronutrients(entries = []) {
  const totals = {};
  let covered = 0;
  for (const e of entries) {
    const m = cleanMicros(e.micros);
    if (!m) continue;
    covered++;
    for (const k of Object.keys(m)) totals[k] = round((totals[k] || 0) + m[k]);
  }
  return covered ? { totals, covered, count: entries.length } : null;
}

// Ingestão diária de referência (RDA/IOM, adultos) por sexo e idade. Sem sexo, não há meta.
export function microGoals(sexo, idade) {
  if (!['M', 'F'].includes(sexo)) return null;
  const age = Number(idade) > 0 ? Number(idade) : 30;
  const male = sexo === 'M';
  return {
    ca: male ? (age > 70 ? 1200 : 1000) : (age > 50 ? 1200 : 1000),
    fe: male ? 8 : (age > 50 ? 8 : 18),
    mg: male ? (age > 30 ? 420 : 400) : (age > 30 ? 320 : 310),
    k: 3500,
    zn: male ? 11 : 8,
    p: 700,
    c: male ? 90 : 75,
    a: male ? 900 : 700,
  };
}
