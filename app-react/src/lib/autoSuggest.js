import { todayDate } from '../data/treinoData';
import { userKey } from './userKey';

// Carga automática: ao iniciar o treino, a Série 1 (e as demais, quando há alvo
// de reps) já vem preenchida com a sugestão do app, em vez de esperar o toque em
// "Usar sugestão". A decisão é pura; quem grava é o useSetActions.

// Qual sugestão aplicar? Platô → a carga de deload; senão a progressão.
// Semana leve e exercício sem histórico não preenchem nada (nada de subir carga).
export function pickAutoSuggestion({ suggestion, plateau, ex }) {
  if (ex?.deload) return null;
  if (plateau && Number.isFinite(Number(plateau.suggestedDeload))) return { carga: plateau.suggestedDeload, reps: null };
  if (suggestion && Number.isFinite(Number(suggestion.suggestedCarga))) {
    return { carga: suggestion.suggestedCarga, reps: suggestion.suggestedReps ?? null };
  }
  return null;
}

const markKey = (dia, nome) => userKey(`auto_sug_${todayDate()}_${dia}_${nome}`);

// Cada exercício é preenchido uma vez por dia: se a pessoa apagar o valor, ele não volta sozinho.
export function wasAutoFilled(dia, nome) {
  return localStorage.getItem(markKey(dia, nome)) === '1';
}

export function markAutoFilled(dia, nome) {
  localStorage.setItem(markKey(dia, nome), '1');
}

// Já tem algo digitado ou marcado neste exercício? Então não mexe.
export function hasSetInput(dia, nome, setCount) {
  for (let n = 1; n <= setCount; n++) {
    const get = f => localStorage.getItem(`set_${dia}_${nome}_${n}_${f}`);
    if (get('carga') || get('reps') || get('done') === 'true') return true;
  }
  return false;
}
