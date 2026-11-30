import { db } from './supabase';
import { invalidateExerciseHistory } from './records';

// Corrigir um treino passado (Histórico → detalhe → ✏️ Editar): ajusta carga,
// reps e se a série foi concluída. Só dias anteriores a hoje: o treino de hoje
// vive no aparelho (modo ao vivo) e editar por aqui brigaria com ele. Tudo em kg,
// como o resto do histórico. Cardio e séries por tempo ficam como estão.
export const MAX_REPS = 999;
export const MAX_CARGA = 1000;
export const MIN_CARGA = -500; // máquina assistida

export function canEditSession(session, today) {
  return !!session?.id && !!session.date && session.date < today;
}

export function isEditableExercise(ex) {
  return !ex.cardio && !ex.timed;
}

// Texto do campo → número, vazio → null; devolve { value } ou { error }.
function parseField(text, { min, max, integer }) {
  const raw = String(text ?? '').trim().replace(',', '.');
  if (raw === '') return { value: null };
  const n = Number(raw);
  if (!Number.isFinite(n) || (integer && !Number.isInteger(n)) || n < min || n > max) return { error: true };
  return { value: n };
}

export function parseSetDraft({ carga, reps }) {
  const c = parseField(carga, { min: MIN_CARGA, max: MAX_CARGA, integer: false });
  const r = parseField(reps, { min: 0, max: MAX_REPS, integer: true });
  if (c.error || r.error) return { error: c.error ? 'carga' : 'reps' };
  return { carga: c.value, reps: r.value };
}

export const draftKey = (nome, n) => `${nome}|${n}`;

// Rascunho inicial: o que a sessão já tem, como texto.
export function initialDrafts(session) {
  const drafts = {};
  session.exercises.filter(isEditableExercise).forEach(ex => {
    ex.sets.forEach(s => {
      drafts[draftKey(ex.nome, s.n)] = {
        carga: s.carga === null || s.carga === undefined ? '' : String(s.carga),
        reps: s.reps === null || s.reps === undefined ? '' : String(s.reps),
        done: !!s.done,
      };
    });
  });
  return drafts;
}

// Compara o rascunho com a sessão: só as séries que mudaram, prontas para gravar.
// Devolve { rows, error } — error = { nome, n, field } na primeira série inválida.
export function buildEdits(session, drafts) {
  const rows = [];
  for (const ex of session.exercises.filter(isEditableExercise)) {
    for (const s of ex.sets) {
      const d = drafts[draftKey(ex.nome, s.n)];
      if (!d) continue;
      const parsed = parseSetDraft(d);
      if (parsed.error) return { rows: [], error: { nome: ex.nome, n: s.n, field: parsed.error } };
      const before = { carga: s.carga ?? null, reps: s.reps ?? null, done: !!s.done };
      if (parsed.carga !== before.carga || parsed.reps !== before.reps || d.done !== before.done) {
        rows.push({ workout_id: session.id, exercise_name: ex.nome, set_number: s.n, carga: parsed.carga, reps: parsed.reps, completed: d.done });
      }
    }
  }
  return { rows, error: null };
}

export async function saveSessionEdits(rows) {
  if (!rows.length) return;
  const { error } = await db.from('exercise_sets').upsert(rows, { onConflict: 'workout_id,exercise_name,set_number' });
  if (error) throw error;
  // Recordes, sugestões e histórico por exercício leem do banco: refaz a consulta.
  invalidateExerciseHistory();
}
