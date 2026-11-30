import { todayDate } from '../data/treinoData';

// "Trocar só hoje": o aparelho está ocupado ou algo incomodou, mas o plano não
// deve mudar. A troca fica só neste aparelho (chave day_swaps com a data) e
// vale para o dia de hoje: amanhã o plano volta inteiro sozinho. Como as séries
// são guardadas por nome do exercício, o substituto começa com séries limpas e
// o histórico do original continua intacto.
const STORAGE_KEY = 'day_swaps';

// { date, swaps: { [dia]: { [nomeOriginal]: { nome, tecnica } } } } — só de hoje.
function read(date = todayDate()) {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    if (saved && saved.date === date && saved.swaps && typeof saved.swaps === 'object') return saved;
  } catch { /* valor corrompido ou sem storage: sem trocas */ }
  return { date, swaps: {} };
}

function write(state) {
  try {
    const empty = Object.values(state.swaps).every(d => !Object.keys(d).length);
    if (empty) localStorage.removeItem(STORAGE_KEY);
    else localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch { /* sem storage: a troca só não persiste */ }
}

export function readDaySwaps(dia, date = todayDate()) {
  return read(date).swaps[dia] || {};
}

export function saveDaySwap(dia, original, option, date = todayDate()) {
  const state = read(date);
  const day = { ...(state.swaps[dia] || {}) };
  // Trocar de novo um exercício que já é um substituto continua apontando para o original do plano.
  const source = Object.keys(day).find(k => day[k].nome === original) || original;
  day[source] = { nome: option.nome, tecnica: option.tecnica || '' };
  write({ date, swaps: { ...state.swaps, [dia]: day } });
}

export function clearDaySwap(dia, original, date = todayDate()) {
  const state = read(date);
  const day = { ...(state.swaps[dia] || {}) };
  delete day[original];
  write({ date, swaps: { ...state.swaps, [dia]: day } });
}

// Dia com os substitutos no lugar dos exercícios trocados (mesma prescrição de
// séries, reps e descanso). `swappedFrom` guarda o nome do plano para desfazer.
export function applyDaySwaps(day, date = todayDate()) {
  if (!day) return day;
  const swaps = readDaySwaps(day.dia, date);
  if (!Object.keys(swaps).length) return day;
  const taken = new Set((day.exercicios || []).map(e => e.nome));
  return {
    ...day,
    exercicios: (day.exercicios || []).map(ex => {
      const swap = swaps[ex.nome];
      // Se o substituto já está no dia por outro caminho, ignora (nomes repetidos dividiriam as séries).
      if (!swap || (taken.has(swap.nome) && swap.nome !== ex.nome)) return ex;
      return { ...ex, nome: swap.nome, tecnica: swap.tecnica, swappedFrom: ex.nome };
    }),
  };
}
