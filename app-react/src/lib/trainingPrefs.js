// Ajustes do treino guardados na conta (user_metadata), para valerem em
// qualquer aparelho. Leitura síncrona: as telas de série precisam dela a cada render.
export const WEIGHT_UNITS = ['kg', 'lb'];

export function weightUnit(user) {
  return user?.user_metadata?.weightUnit === 'lb' ? 'lb' : 'kg';
}

// Preencher a carga sugerida sozinho ao começar o exercício.
export function autoSuggestOn(user) {
  return user?.user_metadata?.autoSuggest === true;
}
