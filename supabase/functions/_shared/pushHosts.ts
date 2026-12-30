// Para onde uma inscrição de push pode apontar. O endpoint vem do aparelho do
// usuário: sem esta lista, qualquer um faria a função chamar o endereço que
// quisesse.
const EXACT_HOSTS = ['fcm.googleapis.com', 'android.googleapis.com', 'jmt17.google.com'];
const HOST_SUFFIXES = ['.push.services.mozilla.com', '.push.apple.com', '.notify.windows.com'];

export function isAllowedPushEndpoint(endpoint: unknown): boolean {
  if (typeof endpoint !== 'string') return false;
  // Token do app Android: não é URL, o envio vai sempre para o FCM.
  if (endpoint.startsWith('fcm:')) return endpoint.length > 4;
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return false;
  }
  // `port` vazio = 443 (a URL omite a porta padrão do https).
  if (url.protocol !== 'https:' || url.port !== '' || url.username || url.password) return false;
  return EXACT_HOSTS.includes(url.hostname) || HOST_SUFFIXES.some((s) => url.hostname.endsWith(s));
}
