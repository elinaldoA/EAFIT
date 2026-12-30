// Cabeçalhos CORS pras edge functions chamadas pelo navegador (app-react/
// app-admin) via supabase-js .functions.invoke(). Sem isso, o preflight
// OPTIONS que o navegador manda antes do POST (por causa do header
// Authorization customizado) cai na própria função, que respondia 405 sem
// Access-Control-Allow-Origin — o navegador bloqueia o POST real e
// supabase-js reporta só "Failed to send a request to the Edge Function",
// sem detalhe nenhum do erro de verdade.
//
// Restrito a uma allowlist (em vez de '*'): essas funções expõem ações
// privilegiadas (excluir conta, banir/editar/apagar usuário, broadcast).
// A autorização de verdade já vem do JWT + checagem is_admin no corpo da
// função — CORS sozinho não protege nada —, mas restringir a origem evita
// que um site qualquer consiga ao menos tentar a chamada a partir do
// navegador de um usuário/admin logado.
// Produção: landing na raiz, app-react em /app/, app-admin em /admin/.
const PRODUCTION_ORIGIN = 'https://eafit.com.br';
// Origem da WebView do app Android (Capacitor): não é máquina de desenvolvimento.
export const ANDROID_APP_ORIGIN = 'https://localhost';

// Origens extras (desenvolvimento, endereço antigo) vêm do secret
// CORS_ALLOWED_ORIGINS, separadas por vírgula. Sem ele, só produção.
function extraOrigins(): string[] {
  try {
    return (Deno.env.get('CORS_ALLOWED_ORIGINS') || '').split(',').map((o) => o.trim()).filter(Boolean);
  } catch {
    return []; // sem permissão de ler variáveis (testes)
  }
}

export function allowedOrigins(): string[] {
  return [PRODUCTION_ORIGIN, ANDROID_APP_ORIGIN, ...extraOrigins()];
}

export function corsHeadersFor(req: Request): Record<string, string> {
  const origin = req.headers.get('origin') || '';
  const allowOrigin = allowedOrigins().includes(origin) ? origin : PRODUCTION_ORIGIN;
  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Vary': 'Origin',
  };
}
