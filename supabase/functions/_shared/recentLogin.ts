// Ações sem volta pedem um login feito há pouco, não só uma sessão aberta. O
// claim `amr` do token guarda quando cada método de login foi usado NESTA
// sessão e não muda na renovação automática.
//
// Só lê o conteúdo: chame depois de auth.getUser() ter validado o mesmo token.
export const RECENT_LOGIN_SECONDS = 15 * 60;

export function hasRecentLogin(authHeader: string, maxAgeSeconds = RECENT_LOGIN_SECONDS, nowMs = Date.now()): boolean {
  try {
    const part = authHeader.replace(/^Bearer\s+/i, '').split('.')[1] || '';
    const base64 = part.replace(/-/g, '+').replace(/_/g, '/');
    const claims = JSON.parse(atob(base64 + '='.repeat((4 - (base64.length % 4)) % 4)));
    if (!Array.isArray(claims.amr)) return false;
    return claims.amr.some((a: { method?: string; timestamp?: number }) =>
      a?.method !== 'token_refresh' && Number(a?.timestamp) >= nowMs / 1000 - maxAgeSeconds);
  } catch {
    return false;
  }
}
