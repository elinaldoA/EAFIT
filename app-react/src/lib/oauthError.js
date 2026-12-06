// Volta do Google (ou de um link de e-mail antigo) que falhou na web: o Supabase
// devolve o motivo no endereço (?error=... ou #error=...). No app Android quem
// trata é lib/nativeAuth.js.
const KEYS = ['error', 'error_code', 'error_description'];

// Devolve { code } e tira o erro da barra de endereço, ou null.
export function takeOAuthError(win = window) {
  const url = new URL(win.location.href);
  const hash = new URLSearchParams(url.hash.replace(/^#/, ''));
  const get = key => url.searchParams.get(key) || hash.get(key);
  if (!get('error') && !get('error_code')) return null;
  const code = get('error_code') || get('error');
  const inHash = KEYS.some(key => hash.has(key));
  KEYS.forEach(key => url.searchParams.delete(key));
  win.history.replaceState(win.history.state, '', url.pathname + url.search + (inHash ? '' : url.hash));
  return { code };
}
