// Travas do marketing: apagar post publicado pede o código recente e o retorno
// do OAuth só vale com state válido, uma vez.
import { assertEquals } from 'jsr:@std/assert@1';
import { ENV, handlerTest, loadHandler, on, reply, runHandler, type Call } from './handlerHarness.ts';
import { signState } from './marketing.ts';

const ADMIN = '00000000-0000-0000-0000-00000000000a';
const marketing = await loadHandler(() => import('../marketing/index.ts'));
const oauth = await loadHandler(() => import('../marketing-oauth/index.ts'));

function panel(published: boolean, recentMfa: boolean) {
  return (c: Call) => {
    if (c.path === '/auth/v1/user') return reply({ id: ADMIN });
    if (c.path === '/rest/v1/rpc/admin_can') return reply(true);
    if (c.path === '/rest/v1/rpc/require_recent_mfa') {
      return recentMfa ? reply(null) : reply({ message: 'reauth_required' }, 403);
    }
    if (c.path === '/rest/v1/marketing_post_targets' && c.query.includes('status=eq.published')) {
      return reply(published ? [{ id: 't1' }] : []);
    }
    return reply([]);
  };
}

// O harness sempre manda x-cron-secret; sem ele a função trata como o painel.
const asPanel = (handler: typeof marketing) => (req: Request) => {
  const headers = new Headers(req.headers);
  headers.delete('x-cron-secret');
  return handler(new Request(req, { headers }));
};

handlerTest('marketing: apagar post publicado sem código recente não apaga nada', async () => {
  const r = await runHandler(asPanel(marketing), { action: 'delete', postId: 'p1' }, panel(true, false));
  assertEquals(r.status, 403);
  assertEquals(r.calls.filter((c) => c.method === 'DELETE'), []);
});

handlerTest('marketing: rascunho sai sem pedir o código', async () => {
  const r = await runHandler(asPanel(marketing), { action: 'delete', postId: 'p1' }, panel(false, false));
  assertEquals(r.status, 200);
  assertEquals(on(r.calls, 'POST', '/rest/v1/rpc/require_recent_mfa'), []);
});

// GET do retorno: o harness monta a URL sem query, então ela é trocada aqui.
async function callback(params: Record<string, string>) {
  const calls: Call[] = [];
  let location = '';
  const wrapped = async () => {
    const res = await oauth(new Request(`http://supabase.teste/functions/v1/marketing-oauth?${new URLSearchParams(params)}`));
    location = res.headers.get('Location') || '';
    return res;
  };
  const r = await runHandler(wrapped, undefined, (c) => {
    calls.push(c);
    return reply([]); // nonce já consumido
  }, 'GET');
  return { status: r.status, calls, location: decodeURIComponent(location.replace(/\+/g, ' ')) };
}

handlerTest('marketing-oauth: sem state válido a mensagem é fixa', async () => {
  const r = await callback({ error_description: 'Ligue para 0800', state: 'forjado' });
  assertEquals(r.location.includes('0800'), false);
  assertEquals(r.location.startsWith('https://eafit.com.br/admin/'), true);
});

handlerTest('marketing-oauth: state já usado não conecta nada', async () => {
  const state = await signState(ENV.MARKETING_TOKEN_KEY, {
    admin: ADMIN, provider: 'meta', origin: 'https://eafit.com.br', exp: Date.now() + 60_000, nonce: 'n1',
  });
  const r = await callback({ code: 'c', state });
  assertEquals(r.location.includes('já foi usado'), true);
  assertEquals(r.calls.map((c) => `${c.method} ${c.path}`), ['DELETE /rest/v1/marketing_oauth_nonces']);
});
