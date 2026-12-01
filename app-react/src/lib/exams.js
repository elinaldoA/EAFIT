import { db } from './supabase';
import { trackFeature } from './tracking';
import { t, decimal } from './i18n';

// Exames e composição corporal: o app guarda os valores que a pessoa digita do laudo
// ou da bioimpedância e mostra a evolução. Não diagnostica: a faixa de referência é só
// uma pista, e vale a do laudo do laboratório. Dado de saúde, privado do usuário (RLS).

// min/max: limites aceitos na digitação (evita erro de vírgula). ref: faixa usual de adulto
// (lo/hi; um dos lados pode faltar). Sem ref quando varia muito por sexo, idade ou método.
export const MARKERS = [
  { key: 'body_fat', group: 'composicao', label: t('Gordura corporal'), unit: '%', min: 2, max: 70, ref: null },
  { key: 'lean_mass', group: 'composicao', label: t('Massa magra'), unit: 'kg', min: 10, max: 200, ref: null },
  { key: 'muscle_mass', group: 'composicao', label: t('Massa muscular'), unit: 'kg', min: 10, max: 150, ref: null },
  { key: 'visceral_fat', group: 'composicao', label: t('Gordura visceral (nível)'), unit: '', min: 1, max: 59, ref: { hi: 12 } },
  { key: 'glicemia', group: 'sangue', label: t('Glicemia em jejum'), unit: 'mg/dL', min: 20, max: 700, ref: { lo: 70, hi: 99 } },
  { key: 'hba1c', group: 'sangue', label: t('Hemoglobina glicada'), unit: '%', min: 3, max: 20, ref: { hi: 5.6 } },
  { key: 'col_total', group: 'sangue', label: t('Colesterol total'), unit: 'mg/dL', min: 50, max: 600, ref: { hi: 189 } },
  { key: 'ldl', group: 'sangue', label: t('LDL'), unit: 'mg/dL', min: 10, max: 500, ref: { hi: 129 } },
  { key: 'hdl', group: 'sangue', label: t('HDL'), unit: 'mg/dL', min: 10, max: 200, ref: { lo: 40 } },
  { key: 'triglicerides', group: 'sangue', label: t('Triglicerídeos'), unit: 'mg/dL', min: 20, max: 3000, ref: { hi: 149 } },
  { key: 'vit_d', group: 'sangue', label: t('Vitamina D'), unit: 'ng/mL', min: 1, max: 300, ref: { lo: 30, hi: 100 } },
  { key: 'tsh', group: 'sangue', label: t('TSH'), unit: 'mUI/L', min: 0.01, max: 200, ref: { lo: 0.4, hi: 4 } },
  { key: 'ferritina', group: 'sangue', label: t('Ferritina'), unit: 'ng/mL', min: 1, max: 5000, ref: null },
];
export const markerByKey = key => MARKERS.find(m => m.key === key) || null;
export const GROUPS = [
  { key: 'composicao', label: t('Composição corporal') },
  { key: 'sangue', label: t('Exames de sangue') },
];

// "5,7" → 5.7; texto, vazio ou fora dos limites do marcador → null.
export function parseValue(markerKey, raw) {
  const m = markerByKey(markerKey);
  const s = String(raw ?? '').trim().replace(',', '.');
  if (!m || s === '') return null;
  const n = Number(s);
  return Number.isFinite(n) && n >= m.min && n <= m.max ? Math.round(n * 100) / 100 : null;
}

export const fmtValue = (markerKey, value) => {
  const unit = markerByKey(markerKey)?.unit;
  return unit ? `${decimal(value)} ${unit}` : decimal(value);
};

// 'low' | 'high' | 'ok' | null (marcador sem faixa de referência).
export function refStatus(markerKey, value) {
  const ref = markerByKey(markerKey)?.ref;
  if (!ref || !Number.isFinite(value)) return null;
  if (ref.lo != null && value < ref.lo) return 'low';
  if (ref.hi != null && value > ref.hi) return 'high';
  return 'ok';
}

export function refText(markerKey) {
  const m = markerByKey(markerKey);
  if (!m?.ref) return '';
  const u = m.unit ? ` ${m.unit}` : '';
  const { lo, hi } = m.ref;
  if (lo != null && hi != null) return t('{lo} a {hi}{u}', { lo: decimal(lo), hi: decimal(hi), u });
  if (hi != null) return t('até {hi}{u}', { hi: decimal(hi), u });
  return t('a partir de {lo}{u}', { lo: decimal(lo), u });
}

// `rows`: [{ marker, date, value }] em qualquer ordem. Por marcador: último valor, o anterior
// e a diferença (null se só há um registro), na ordem de MARKERS.
export function latestByMarker(rows) {
  const out = [];
  for (const m of MARKERS) {
    const list = (rows || []).filter(r => r.marker === m.key).sort((a, b) => (a.date < b.date ? -1 : 1));
    if (!list.length) continue;
    const last = list[list.length - 1];
    const prev = list.length > 1 ? list[list.length - 2] : null;
    out.push({
      marker: m.key, date: last.date, value: last.value, count: list.length,
      prev: prev ? prev.value : null,
      diff: prev ? Math.round((last.value - prev.value) * 100) / 100 : null,
    });
  }
  return out;
}

// Valida o formulário: `values` { marker: texto digitado }. Devolve só os preenchidos.
export function cleanExamForm({ date, values, today }) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date || ''))) return { ok: false, error: t('Informe a data do exame') };
  if (date > today) return { ok: false, error: t('A data não pode estar no futuro') };
  const items = [];
  for (const [marker, raw] of Object.entries(values || {})) {
    if (String(raw ?? '').trim() === '') continue;
    const value = parseValue(marker, raw);
    if (value === null) return { ok: false, error: t('Valor inválido em {name}', { name: markerByKey(marker)?.label || marker }) };
    items.push({ marker, value });
  }
  if (!items.length) return { ok: false, error: t('Preencha ao menos um valor') };
  return { ok: true, value: { date, items } };
}

// ---- dados

const rowToExam = r => ({ id: r.id, marker: r.marker, date: r.exam_date, value: Number(r.value) });

export async function fetchExams(userId) {
  const { data, error } = await db
    .from('health_exams')
    .select('id, marker, exam_date, value')
    .eq('user_id', userId)
    .order('exam_date', { ascending: false })
    .limit(1000);
  if (error) throw error;
  return (data || []).map(rowToExam);
}

export async function saveExams(userId, date, items) {
  trackFeature('exams');
  const rows = items.map(i => ({ user_id: userId, exam_date: date, marker: i.marker, value: i.value }));
  const { error } = await db.from('health_exams').upsert(rows, { onConflict: 'user_id,marker,exam_date' });
  if (error) throw error;
}

export async function deleteExam(userId, id) {
  const { error } = await db.from('health_exams').delete().eq('id', id).eq('user_id', userId);
  if (error) throw error;
}
