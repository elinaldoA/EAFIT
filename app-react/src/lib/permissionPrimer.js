// Tela explicativa ANTES do pedido de permissão do sistema (localização e atividade
// física): a decisão e a lembrança do "Agora não". Sem plugin nenhum aqui, para os
// módulos de GPS e de passos poderem importar sem ciclo; a conversa com o aparelho
// fica em permissionDevice.js.

export const KINDS = ['location', 'activity'];
export const REOFFER_AFTER_DAYS = 14;
const KEY = kind => `eafit_perm_primer_${kind}`;

// Estados: 'granted' | 'prompt' (nunca perguntou) | 'prompt-with-rationale' (negou uma
// vez, o sistema ainda deixa perguntar) | 'denied' (bloqueada: só pelas configurações)
// | 'unsupported' (sem suporte aqui: não há o que explicar).
//
// 'ask'      -> mostrar a explicação e depois pedir ao sistema
// 'settings' -> bloqueada: orientar a abrir as configurações do aparelho
// null       -> não mostrar (concedida, sem suporte ou a pessoa já respondeu há pouco)
export function primerMode(state, answeredAt, now = Date.now()) {
  if (state !== 'prompt' && state !== 'prompt-with-rationale' && state !== 'denied') return null;
  if (answeredAt && now - answeredAt < REOFFER_AFTER_DAYS * 86400000) return null;
  return state === 'denied' ? 'settings' : 'ask';
}

export function readAnsweredAt(kind) {
  try {
    const v = Number(localStorage.getItem(KEY(kind)));
    return Number.isFinite(v) && v > 0 ? v : null;
  } catch {
    return null;
  }
}

// "Agora não" ou depois do pedido ao sistema: não insiste por REOFFER_AFTER_DAYS dias.
export function markPrimerAnswered(kind, now = Date.now()) {
  try { localStorage.setItem(KEY(kind), String(now)); } catch { /* armazenamento bloqueado */ }
}

// A pessoa já respondeu há pouco: o resto do app não pede de novo por conta própria.
export const wasRecentlyAnswered = (kind, now = Date.now()) => {
  const at = readAnsweredAt(kind);
  return !!at && now - at < REOFFER_AFTER_DAYS * 86400000;
};
