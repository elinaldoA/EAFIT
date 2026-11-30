import { db } from './supabase';
import { trackFeature } from './tracking';
import { addDays } from './pause';
import { t } from './i18n';

// Suplementos e medicamentos: o que a pessoa toma, em que horários, e o que já
// tomou em cada dia. O app só lembra e registra; não sugere dose nem diz o que
// tomar. Dado de saúde: privado do usuário (RLS).
export const MAX_TIMES = 6;
export const MAX_ITEMS = 30;
const CACHE_KEY = 'supplements_cache';

export const SUPP_KINDS = [
  { key: 'suplemento', emoji: '💊', label: t('Suplemento') },
  { key: 'medicamento', emoji: '🩺', label: t('Medicamento') },
];

// Atalhos para o cadastro (só o nome; a dose a pessoa escreve).
export const SUPP_PRESETS = [
  { name: 'Creatina', kind: 'suplemento', times: ['08:00'] },
  { name: 'Whey protein', kind: 'suplemento', times: ['18:00'] },
  { name: 'Ômega 3', kind: 'suplemento', times: ['12:00'] },
  { name: 'Vitamina D', kind: 'suplemento', times: ['08:00'] },
  { name: 'Magnésio', kind: 'suplemento', times: ['21:00'] },
  { name: 'Multivitamínico', kind: 'suplemento', times: ['08:00'] },
];

// "8", "8:5", "830", "08:30" → "08:30"; inválido → null.
export function normalizeTime(raw) {
  const s = String(raw ?? '').trim().replace(/h/i, ':').replace(/:$/, '');
  let h; let m;
  if (/^\d{1,2}:\d{1,2}$/.test(s)) [h, m] = s.split(':').map(Number);
  else if (/^\d{1,2}$/.test(s)) { h = Number(s); m = 0; }
  else if (/^\d{3,4}$/.test(s)) { h = Number(s.slice(0, -2)); m = Number(s.slice(-2)); }
  else return null;
  if (!(h >= 0 && h <= 23 && m >= 0 && m <= 59)) return null;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

// "8, 14:30 e 22h" → ['08:00','14:30','22:00'] (sem repetir, em ordem, até MAX_TIMES).
// Devolve null se algum horário for inválido ou se não vier nenhum.
export function parseTimes(raw) {
  const parts = String(raw ?? '').split(/[,;\s]+/).map(p => p.trim()).filter(p => p && !/^e$/i.test(p));
  if (!parts.length) return null;
  const out = [];
  for (const p of parts) {
    const n = normalizeTime(p);
    if (!n) return null;
    if (!out.includes(n)) out.push(n);
  }
  return out.length && out.length <= MAX_TIMES ? out.sort() : null;
}

// Valida e limpa o que veio do formulário. Devolve { ok, value } ou { ok:false, error }.
export function cleanSupplement({ name, dose, kind, times }) {
  const n = String(name ?? '').trim().replace(/\s+/g, ' ');
  if (!n) return { ok: false, error: t('Dê um nome ao item') };
  if (n.length > 80) return { ok: false, error: t('Nome muito longo (até 80 letras)') };
  const d = String(dose ?? '').trim();
  if (d.length > 60) return { ok: false, error: t('Dose muito longa (até 60 letras)') };
  const tm = Array.isArray(times) ? times : parseTimes(times);
  if (!tm || !tm.length) return { ok: false, error: t('Informe ao menos um horário válido, como 08:00') };
  return { ok: true, value: { name: n, dose: d || null, kind: kind === 'medicamento' ? 'medicamento' : 'suplemento', times: tm } };
}

const rowToItem = r => ({
  id: r.id, name: r.name, dose: r.dose || '', kind: r.kind, times: [...(r.times || [])].sort(),
  active: r.active !== false, createdOn: String(r.created_at || '').slice(0, 10),
});

export async function fetchSupplements(userId) {
  const { data, error } = await db
    .from('supplements')
    .select('id, name, dose, kind, times, active, created_at')
    .eq('user_id', userId)
    .order('created_at', { ascending: true });
  if (error) throw error;
  return (data || []).map(rowToItem);
}

export async function createSupplement(userId, value) {
  trackFeature('supplements');
  const { data, error } = await db
    .from('supplements')
    .insert({ user_id: userId, ...value })
    .select('id, name, dose, kind, times, active, created_at')
    .single();
  if (error) throw error;
  return rowToItem(data);
}

export async function updateSupplement(userId, id, patch) {
  const { error } = await db.from('supplements').update(patch).eq('id', id).eq('user_id', userId);
  if (error) throw error;
}

export async function deleteSupplement(userId, id) {
  const { error } = await db.from('supplements').delete().eq('id', id).eq('user_id', userId);
  if (error) throw error;
}

export async function fetchSupplementLogs(userId, sinceDate) {
  const { data, error } = await db
    .from('supplement_logs')
    .select('supplement_id, log_date, slot')
    .eq('user_id', userId)
    .gte('log_date', sinceDate);
  if (error) throw error;
  return data || [];
}

export async function setSupplementTaken(userId, supplementId, date, slot, taken) {
  if (taken) {
    const { error } = await db
      .from('supplement_logs')
      .upsert({ user_id: userId, supplement_id: supplementId, log_date: date, slot }, { onConflict: 'supplement_id,log_date,slot', ignoreDuplicates: true });
    if (error) throw error;
    return;
  }
  const { error } = await db.from('supplement_logs').delete()
    .eq('user_id', userId).eq('supplement_id', supplementId).eq('log_date', date).eq('slot', slot);
  if (error) throw error;
}

const keyOf = (id, date, slot) => `${id}|${date}|${slot}`;
export const takenSet = logs => new Set((logs || []).map(l => keyOf(l.supplement_id, l.log_date, l.slot)));

// Doses de um dia, em ordem de horário: [{ item, slot, taken }]. Só itens ativos
// e, no dia da criação, só doses de que ainda dá tempo? Não: conta o dia inteiro.
export function dosesForDay(items, logs, date) {
  const taken = takenSet(logs);
  const out = [];
  for (const item of items || []) {
    if (!item.active || (item.createdOn && date < item.createdOn)) continue;
    for (const slot of item.times) out.push({ item, slot, taken: taken.has(keyOf(item.id, date, slot)) });
  }
  return out.sort((a, b) => a.slot.localeCompare(b.slot) || a.item.name.localeCompare(b.item.name));
}

// Adesão dos últimos `days` dias, hoje incluso. Hoje só conta as doses que já
// passaram do horário (a de logo mais não é falta); dias antes do cadastro do
// item não contam.
export function adherence(items, logs, today, nowHHMM = '23:59', days = 7) {
  let expected = 0; let done = 0;
  for (let i = 0; i < days; i++) {
    const date = addDays(today, -i);
    for (const d of dosesForDay(items, logs, date)) {
      if (date === today && d.slot > nowHHMM && !d.taken) continue;
      expected += 1;
      if (d.taken) done += 1;
    }
  }
  return { expected, done, pct: expected ? Math.round((done / expected) * 100) : null };
}

// Próxima dose ainda não tomada hoje (a partir de agora), ou a primeira atrasada.
export function nextDose(doses, nowHHMM) {
  const pending = doses.filter(d => !d.taken);
  return pending.find(d => d.slot >= nowHHMM) || pending[0] || null;
}

// Cópia local dos itens ativos para o lembrete (ReminderScheduler) funcionar
// sem esperar a rede. Só o que o aviso precisa.
export function cacheSupplements(items) {
  try {
    const slim = (items || []).filter(i => i.active).map(i => ({ id: i.id, name: i.name, dose: i.dose, times: i.times }));
    localStorage.setItem(CACHE_KEY, JSON.stringify(slim));
  } catch { /* sem storage: o lembrete só espera a próxima abertura */ }
  try { window.dispatchEvent(new Event('supplements-changed')); } catch { /* sem window */ }
}

export function readCachedSupplements() {
  try {
    const v = JSON.parse(localStorage.getItem(CACHE_KEY) || '[]');
    return Array.isArray(v) ? v.filter(i => i && i.id && Array.isArray(i.times)) : [];
  } catch {
    return [];
  }
}

export function clearCachedSupplements() {
  try { localStorage.removeItem(CACHE_KEY); } catch { /* sem storage */ }
}
