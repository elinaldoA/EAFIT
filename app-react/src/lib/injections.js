import { db } from './supabase';
import { trackFeature } from './tracking';
import { addDays } from './pause';
import { parseLocalDate } from './utils';
import { t, decimal } from './i18n';

// Injetável semanal (Mounjaro e semelhantes): o app registra as aplicações, lembra
// do dia e mostra o histórico. Não indica dose nem quando subir de dose: isso é do
// médico. Dado de saúde, privado do usuário (RLS).
const CACHE_KEY = 'injection_cache';
const MIN_SPACING_DAYS = 3; // a bula pede ao menos 72 h entre duas doses

// doses: os valores (mg) das canetas de cada marca, só como atalho de preenchimento.
// graceDays: até quantos dias depois do dia combinado a bula aceita aplicar uma dose esquecida.
export const BRANDS = [
  { key: 'mounjaro', name: 'Mounjaro', drug: 'tirzepatida', doses: [2.5, 5, 7.5, 10, 12.5, 15], graceDays: 4 },
  { key: 'ozempic', name: 'Ozempic', drug: 'semaglutida', doses: [0.25, 0.5, 1, 2], graceDays: 5 },
  { key: 'wegovy', name: 'Wegovy', drug: 'semaglutida', doses: [0.25, 0.5, 1, 1.7, 2.4], graceDays: 5 },
  { key: 'outro', name: t('Outro injetável semanal'), drug: null, doses: [], graceDays: null },
];
export const brandByKey = key => BRANDS.find(b => b.key === key) || null;

// Rodízio sugerido dos locais de aplicação.
export const SITES = [
  { key: 'abdomen_dir', label: t('Barriga (direita)') },
  { key: 'abdomen_esq', label: t('Barriga (esquerda)') },
  { key: 'coxa_dir', label: t('Coxa (direita)') },
  { key: 'coxa_esq', label: t('Coxa (esquerda)') },
  { key: 'braco_dir', label: t('Braço (direito)') },
  { key: 'braco_esq', label: t('Braço (esquerdo)') },
];
export const siteLabel = key => SITES.find(s => s.key === key)?.label || '';

export const EFFECTS = [
  { key: 'nausea', label: t('Enjoo') },
  { key: 'vomito', label: t('Vômito') },
  { key: 'diarreia', label: t('Diarreia') },
  { key: 'prisao', label: t('Intestino preso') },
  { key: 'refluxo', label: t('Refluxo') },
  { key: 'fadiga', label: t('Cansaço') },
  { key: 'sem_apetite', label: t('Pouco apetite') },
  { key: 'dor_cabeca', label: t('Dor de cabeça') },
  { key: 'dor_local', label: t('Dor ou vermelhidão no local') },
];
export const effectLabel = key => EFFECTS.find(e => e.key === key)?.label || key;

export const WEEKDAYS = [0, 1, 2, 3, 4, 5, 6]; // 0 = domingo (Date.getDay)

// "2,5" → 2.5; fora de 0,05 a 50 ou texto → null.
export function parseDose(raw) {
  const s = String(raw ?? '').trim().replace(',', '.');
  if (s === '') return null;
  const n = Number(s);
  return Number.isFinite(n) && n >= 0.05 && n <= 50 ? Math.round(n * 100) / 100 : null;
}

export const fmtDose = mg => `${decimal(mg)} mg`;

// Local seguinte do rodízio depois do último usado; sem histórico, o primeiro.
export function nextSite(lastSite) {
  const i = SITES.findIndex(s => s.key === lastSite);
  return SITES[(i + 1) % SITES.length].key;
}

const diffDays = (from, to) => Math.round((parseLocalDate(to).getTime() - parseLocalDate(from).getTime()) / 86400000);
const firstOnOrAfter = (dateStr, weekday) => addDays(dateStr, (weekday - parseLocalDate(dateStr).getDay() + 7) % 7);

// `doses`: [{ date, mg, ... }] em qualquer ordem. Próxima data prevista: o dia da semana
// combinado, pelo menos 3 dias depois da última dose (ou o primeiro desses dias desde o início).
export function dueDate(treatment, doses) {
  const last = (doses || []).reduce((m, d) => (d.date > m ? d.date : m), '');
  return last ? firstOnOrAfter(addDays(last, MIN_SPACING_DAYS), treatment.weekday) : firstOnOrAfter(treatment.startedOn, treatment.weekday);
}

// 'future' (faltam `days`), 'today', 'late' (atrasada `days`, ainda dentro do prazo da bula)
// ou 'skip' (passou do prazo da bula). Marca sem prazo conhecido nunca vira 'skip'.
export function injectionStatus(treatment, doses, today) {
  const due = dueDate(treatment, doses);
  const diff = diffDays(due, today);
  const grace = brandByKey(treatment.brand)?.graceDays ?? null;
  if (diff < 0) return { state: 'future', days: -diff, due };
  if (diff === 0) return { state: 'today', days: 0, due };
  if (grace !== null && diff > grace) return { state: 'skip', days: diff, due };
  return { state: 'late', days: diff, due };
}

// Dose atual (a última aplicada), quantas aplicações seguidas com ela e total.
export function doseSummary(doses) {
  const sorted = [...(doses || [])].sort((a, b) => (a.date < b.date ? 1 : -1));
  if (!sorted.length) return { total: 0, current: null, sameDose: 0, since: null };
  const current = sorted[0].mg;
  let same = 0;
  while (same < sorted.length && sorted[same].mg === current) same += 1;
  return { total: sorted.length, current, sameDose: same, since: sorted[same - 1].date };
}

// Variação de peso desde o início do tratamento: o peso mais próximo de antes (ou do dia) do início
// até o último registro. `weights`: [{ log_date, peso }] em ordem crescente.
export function weightChange(weights, startedOn) {
  const list = (weights || []).filter(w => Number.isFinite(Number(w.peso)));
  if (list.length < 2) return null;
  const before = list.filter(w => w.log_date <= startedOn);
  const base = before.length ? before[before.length - 1] : list.find(w => w.log_date > startedOn);
  const latest = list[list.length - 1];
  if (!base || base.log_date >= latest.log_date) return null;
  const from = Number(base.peso);
  const to = Number(latest.peso);
  return { from, to, diff: Math.round((to - from) * 10) / 10, since: base.log_date };
}

// ---- dados

const T_COLS = 'id, brand, weekday, at_time, started_on, active';
const D_COLS = 'id, treatment_id, dose_date, dose_mg, site, effects, note';

const rowToTreatment = r => ({ id: r.id, brand: r.brand, weekday: r.weekday, time: r.at_time, startedOn: r.started_on, active: r.active });
const rowToDose = r => ({ id: r.id, treatmentId: r.treatment_id, date: r.dose_date, mg: Number(r.dose_mg), site: r.site || null, effects: r.effects || [], note: r.note || '' });

export async function fetchTreatments(userId) {
  const { data, error } = await db.from('injection_treatments').select(T_COLS).eq('user_id', userId).order('created_at', { ascending: false });
  if (error) throw error;
  return (data || []).map(rowToTreatment);
}

export async function createTreatment(userId, { brand, weekday, time, startedOn }) {
  trackFeature('injections');
  const { data, error } = await db
    .from('injection_treatments')
    .insert({ user_id: userId, brand, weekday, at_time: time, started_on: startedOn })
    .select(T_COLS)
    .single();
  if (error) throw error;
  return rowToTreatment(data);
}

export async function updateTreatment(userId, id, patch) {
  const row = {};
  if (patch.weekday != null) row.weekday = patch.weekday;
  if (patch.time != null) row.at_time = patch.time;
  if (patch.active != null) row.active = patch.active;
  const { error } = await db.from('injection_treatments').update(row).eq('id', id).eq('user_id', userId);
  if (error) throw error;
}

export async function deleteTreatment(userId, id) {
  const { error } = await db.from('injection_treatments').delete().eq('id', id).eq('user_id', userId);
  if (error) throw error;
}

export async function fetchDoses(userId, treatmentId) {
  let q = db.from('injection_doses').select(D_COLS).eq('user_id', userId);
  if (treatmentId) q = q.eq('treatment_id', treatmentId);
  const { data, error } = await q.order('dose_date', { ascending: false }).limit(500);
  if (error) throw error;
  return (data || []).map(rowToDose);
}

// Uma aplicação por dia no mesmo tratamento: regravar o dia atualiza o registro.
export async function saveDose(userId, treatmentId, { date, mg, site, effects, note }) {
  const row = {
    user_id: userId, treatment_id: treatmentId, dose_date: date, dose_mg: mg,
    site: site || null, effects: (effects || []).filter(k => EFFECTS.some(e => e.key === k)), note: String(note || '').trim().slice(0, 200) || null,
  };
  const { error } = await db.from('injection_doses').upsert(row, { onConflict: 'treatment_id,dose_date' });
  if (error) throw error;
}

export async function deleteDose(userId, id) {
  const { error } = await db.from('injection_doses').delete().eq('id', id).eq('user_id', userId);
  if (error) throw error;
}

// Valida o que veio do formulário de aplicação.
export function cleanDose({ date, mg, today }) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date || ''))) return { ok: false, error: t('Informe a data da aplicação') };
  if (date > today) return { ok: false, error: t('A data não pode estar no futuro') };
  const dose = parseDose(mg);
  if (dose === null) return { ok: false, error: t('Informe a dose em mg, como 2,5') };
  return { ok: true, value: { date, mg: dose } };
}

// ---- lembrete (cópia local do tratamento ativo)

export function cacheInjection(treatment, doses) {
  try {
    if (treatment && treatment.active) {
      const last = (doses || []).reduce((m, d) => (d.date > m ? d.date : m), '');
      localStorage.setItem(CACHE_KEY, JSON.stringify({
        id: treatment.id, name: brandByKey(treatment.brand)?.name || '', weekday: treatment.weekday, time: treatment.time, lastDose: last,
      }));
    } else {
      localStorage.removeItem(CACHE_KEY);
    }
  } catch { /* sem storage: o lembrete só espera a próxima abertura */ }
  try { window.dispatchEvent(new Event('injection-changed')); } catch { /* sem window */ }
}

export function readCachedInjection() {
  try {
    const v = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null');
    return v && v.id && Number.isInteger(v.weekday) && typeof v.time === 'string' ? v : null;
  } catch {
    return null;
  }
}
