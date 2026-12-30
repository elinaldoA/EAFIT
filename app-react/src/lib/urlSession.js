// Sessão que chega pelo endereço (#access_token=...): o supabase-js a troca
// sozinho ao ser criado, sem avisar. Se já há outra conta aberta no aparelho,
// os códigos saem da barra de endereço antes disso e ficam aqui, na memória,
// até a pessoa confirmar (context/AuthContext.jsx). Mesma lógica de
// app-admin/src/lib/urlSession.js.
const TOKEN_PARAMS = ['access_token', 'refresh_token', 'expires_in', 'expires_at', 'token_type', 'type', 'provider_token', 'provider_refresh_token'];

// A chave em que o supabase-js guarda a sessão do app (padrão da biblioteca).
export function appStorageKey() {
  try { return `sb-${new URL(import.meta.env.VITE_SUPABASE_URL).hostname.split('.')[0]}-auth-token`; } catch { return ''; }
}

// Conta guardada no aparelho ({ id, email }), lida na hora, sem rede.
export function storedUser(storageKey = appStorageKey()) {
  try {
    const user = JSON.parse(localStorage.getItem(storageKey))?.user;
    return user?.id ? user : null;
  } catch {
    return null;
  }
}

function tokenOwner(token) {
  try { return JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).sub || null; } catch { return null; }
}

let held = null;

// Chamada antes de createClient (lib/supabase.js).
export function holdForeignSession(storageKey = appStorageKey(), win = typeof window === 'undefined' ? null : window) {
  if (!win) return;
  const url = new URL(win.location.href);
  const hash = new URLSearchParams(url.hash.slice(1));
  // O supabase-js lê o fragmento e também a query.
  const get = key => url.searchParams.get(key) ?? hash.get(key);
  const access_token = get('access_token');
  const current = access_token && storedUser(storageKey);
  if (!current || tokenOwner(access_token) === current.id) return;
  held = { access_token, refresh_token: get('refresh_token') || '', type: get('type') || '' };
  for (const key of TOKEN_PARAMS) { hash.delete(key); url.searchParams.delete(key); }
  url.hash = hash.toString();
  win.history.replaceState(win.history.state, '', url.pathname + url.search + url.hash);
}

// Entrega o que ficou retido, uma vez só.
export function takeHeldSession() {
  const value = held;
  held = null;
  return value;
}
