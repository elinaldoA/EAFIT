// Conecta as redes da EAFIT ao painel (Marketing → Contas) por OAuth.
//
//   POST { provider: 'meta' | 'tiktok' | 'youtube' } (admin logado, área 'marketing')
//        → { url } da tela de login da Meta, do TikTok ou do Google, com state assinado.
//   GET  ?code=…&state=… (retorno da Meta ou do TikTok)
//        → troca o código por token de longa duração, salva as contas e
//          redireciona de volta para o painel (#/marketing-contas).
//
// Verify JWT desligado: o retorno do OAuth chega sem sessão; quem autoriza é
// o state assinado (admin, validade de 10 min, uso único) mais a reconferência
// da área 'marketing' no retorno. O POST confere o JWT aqui.
//
// Configuração (uma vez):
//   1. developers.facebook.com → Criar app (tipo Empresa) com os casos de uso
//      "Gerenciar tudo na sua Página" e "Gerenciar mensagens e conteúdo no
//      Instagram". Quem conecta precisa ter papel
//      no app (Administrador/Desenvolvedor): assim o acesso padrão basta.
//   2. URI de redirecionamento válida (Login do Facebook):
//      https://btzdetvoneyhzthsmdrp.supabase.co/functions/v1/marketing-oauth
//   3. Secrets: META_APP_ID, META_APP_SECRET (Configurações → Básico)
//      e, se o app tiver "Login do Facebook para Empresas", META_LOGIN_CONFIG_ID
//      e MARKETING_TOKEN_KEY (openssl rand -base64 32; não trocar depois, ou
//      os tokens salvos deixam de abrir e é preciso reconectar).
//   4. TikTok: developers.tiktok.com → app com Login Kit (Web) e Content
//      Posting API (Direct Post ligado), escopos user.info.basic,
//      user.info.profile e video.publish, e a mesma URI de redirecionamento.
//      Secrets TIKTOK_CLIENT_KEY e TIKTOK_CLIENT_SECRET. Até a auditoria do
//      app pelo TikTok os vídeos saem privados; aprovado, TIKTOK_PUBLIC_POSTS=true.
//   5. YouTube: console.cloud.google.com → projeto com a YouTube Data API v3 ativada,
//      tela de consentimento publicada (em "Teste" o acesso vence em 7 dias) e cliente
//      OAuth do tipo Aplicativo da Web com a mesma URI de redirecionamento.
//      Secrets YOUTUBE_CLIENT_ID e YOUTUBE_CLIENT_SECRET. Até o Google auditar o
//      projeto os vídeos saem privados; aprovado, YOUTUBE_PUBLIC_POSTS=true.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { allowedOrigins, ANDROID_APP_ORIGIN, corsHeadersFor } from '../_shared/cors.ts';
import { errorText, PublicError, publicMessage } from '../_shared/errors.ts';
import {
  encryptToken, fetchAdAccounts, GRAPH_BASE, GRAPH_VERSION, makeApi, META_SCOPES, type OAuthState, request, safeFetch, signState, verifyState,
} from '../_shared/marketing.ts';
import { makeTikTokApi, oauthToken, TIKTOK_AUTHORIZE, TIKTOK_SCOPES, tokenFromOAuth } from '../_shared/tiktok.ts';
import {
  myChannel, oauthToken as youtubeOauthToken, tokenFromOAuth as youtubeTokenFromOAuth, YOUTUBE_AUTHORIZE, YOUTUBE_SCOPES,
} from '../_shared/youtube.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY')!;
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const TOKEN_KEY = Deno.env.get('MARKETING_TOKEN_KEY') || '';
const META_APP_ID = Deno.env.get('META_APP_ID') || '';
const META_APP_SECRET = Deno.env.get('META_APP_SECRET') || '';
// App de Empresa com "Login do Facebook para Empresas": a Meta recusa `scope`
// e pede o ID de uma configuração (Login do Facebook para Empresas →
// Configurações) com as mesmas permissões de META_SCOPES.
const META_LOGIN_CONFIG_ID = Deno.env.get('META_LOGIN_CONFIG_ID') || '';
const TIKTOK_CLIENT_KEY = Deno.env.get('TIKTOK_CLIENT_KEY') || '';
const TIKTOK_CLIENT_SECRET = Deno.env.get('TIKTOK_CLIENT_SECRET') || '';
const YOUTUBE_CLIENT_ID = Deno.env.get('YOUTUBE_CLIENT_ID') || '';
const YOUTUBE_CLIENT_SECRET = Deno.env.get('YOUTUBE_CLIENT_SECRET') || '';

const REDIRECT_URI = `${SUPABASE_URL}/functions/v1/marketing-oauth`;
// Para onde o retorno pode mandar o admin de volta (o painel fica em /admin/).
// Em desenvolvimento, acrescente a origem em CORS_ALLOWED_ORIGINS.
const ADMIN_ORIGINS = allowedOrigins().filter((o) => o !== ANDROID_APP_ORIGIN);
const net = safeFetch((input, init) => fetch(input, init));

// Troca de código/token: os segredos vão no corpo do POST, nunca na URL.
const metaToken = (params: Record<string, string>) => request(net, `${GRAPH_BASE}/oauth/access_token`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
  body: new URLSearchParams(params),
});

const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);

function back(origin: string, params: Record<string, string>) {
  const q = new URLSearchParams(params);
  return new Response(null, { status: 302, headers: { Location: `${origin}/admin/#/marketing-contas?${q}` } });
}

type SavedAccount = {
  platform: 'facebook' | 'instagram' | 'tiktok' | 'youtube'; external_id: string; name: string; username?: string | null;
  picture_url?: string | null; parent_id?: string | null; token_expires_at?: string | null;
};

async function saveAccount(account: SavedAccount, token: string, adminId: string): Promise<string> {
  const { data, error } = await admin.from('marketing_accounts').upsert({
    ...account, status: 'ok', status_detail: null, connected_by: adminId, connected_at: new Date().toISOString(),
  }, { onConflict: 'platform,external_id' }).select('id').single();
  if (error) throw error;
  const { error: tokErr } = await admin.from('marketing_tokens').upsert({
    account_id: data.id, token_enc: await encryptToken(TOKEN_KEY, token), updated_at: new Date().toISOString(),
  });
  if (tokErr) throw tokErr;
  return data.id as string;
}

// Contas de anúncios (só leitura, para Marketing -> Resultados -> Posts promovidos).
// Nunca derruba a conexão: devolve uma linha para o aviso de "conectado" dizendo o que
// aconteceu (e por que, quando não achou nenhuma conta).
async function saveAdAccounts(userToken: string, adminId: string): Promise<string> {
  try {
    const api = makeApi(net, GRAPH_BASE, userToken);
    const perms = await api.get('/me/permissions').catch(() => null);
    const list = ((perms?.data as { permission: string; status: string }[]) || []);
    if (list.length && !list.some((p) => p.permission === 'ads_read' && p.status === 'granted')) {
      return 'Anúncios: a Meta não concedeu ads_read (acrescente a permissão na configuração do login e reconecte)';
    }
    const accounts = await fetchAdAccounts(api);
    // Contas que ficam dentro da empresa (Business Manager) não aparecem em /me/adaccounts.
    try {
      const biz = await api.get('/me/businesses', { fields: 'id', limit: 20 });
      for (const b of (biz.data as { id: string }[]) || []) {
        for (const edge of ['owned_ad_accounts', 'client_ad_accounts']) {
          const r = await api.get(`/${b.id}/${edge}`, { fields: 'account_id,name,currency,account_status', limit: 50 }).catch(() => null);
          for (const a of ((r?.data as Record<string, unknown>[]) || [])) {
            const id = String(a.account_id || '');
            if (id && !accounts.some((x) => x.id === id)) {
              accounts.push({ id, name: String(a.name || ''), currency: String(a.currency || 'BRL'), account_status: Number(a.account_status) || null });
            }
          }
        }
      }
    } catch (err) {
      console.warn('marketing-oauth: contas de anúncios da empresa não lidas:', errorText(err));
    }
    if (!accounts.length) return 'Anúncios: nenhuma conta de anúncios encontrada para este login';
    const token_enc = await encryptToken(TOKEN_KEY, userToken);
    const { error } = await admin.from('marketing_ad_accounts').upsert(accounts.map((a) => ({
      ...a, token_enc, connected_by: adminId, connected_at: new Date().toISOString(),
    })));
    if (error) throw error;
    return `Anúncios: ${accounts.length} conta(s)`;
  } catch (err) {
    console.warn('marketing-oauth: contas de anúncios não salvas:', errorText(err));
    return `Anúncios: não ligados (${publicMessage(err).slice(0, 150)})`;
  }
}

// Páginas que a pessoa administra + o Instagram profissional ligado a cada
// uma. Token de Página tirado de um token de usuário de longa duração não expira.
async function connectMeta(code: string, adminId: string): Promise<string[]> {
  const short = await metaToken({ client_id: META_APP_ID, client_secret: META_APP_SECRET, redirect_uri: REDIRECT_URI, code });
  // Com configuração de token de usuário do sistema (Login para Empresas) o
  // token já não expira e a troca pode ser recusada: segue com o que veio.
  let userToken = String(short.access_token);
  try {
    const long = await metaToken({
      grant_type: 'fb_exchange_token', client_id: META_APP_ID, client_secret: META_APP_SECRET, fb_exchange_token: userToken,
    });
    if (long.access_token) userToken = String(long.access_token);
  } catch (err) {
    console.warn('marketing-oauth: troca por token longo recusada, usando o original:', errorText(err));
  }
  const pages = await makeApi(net, GRAPH_BASE, userToken).get('/me/accounts', {
    fields: 'id,name,access_token,picture{url},instagram_business_account{id,username,name,profile_picture_url}',
    limit: 100,
  });
  const names: string[] = [];
  for (const p of (pages.data as Record<string, any>[]) || []) {
    const pageId = await saveAccount({
      platform: 'facebook', external_id: String(p.id), name: String(p.name || ''), picture_url: p.picture?.data?.url || null,
    }, String(p.access_token), adminId);
    names.push(`Facebook: ${p.name}`);
    const ig = p.instagram_business_account;
    if (ig?.id) {
      await saveAccount({
        platform: 'instagram', external_id: String(ig.id), name: String(ig.name || ig.username || ''), username: ig.username || null,
        picture_url: ig.profile_picture_url || null, parent_id: pageId,
      }, String(p.access_token), adminId);
      names.push(`Instagram: @${ig.username}`);
    }
  }
  // Só com Página conectada: sem isso o token de anúncios ficaria guardado sem
  // nenhuma conta para desconectar depois.
  if (names.length) names.push(await saveAdAccounts(userToken, adminId));
  return names;
}

// O que fica cifrado é o par acesso (24 h) + refresh (1 ano); token_expires_at
// guarda o vencimento do refresh, que o cron renova antes de vencer.
async function connectTikTok(code: string, adminId: string): Promise<string[]> {
  const r = await oauthToken(net, {
    client_key: TIKTOK_CLIENT_KEY, client_secret: TIKTOK_CLIENT_SECRET, code, grant_type: 'authorization_code', redirect_uri: REDIRECT_URI,
  });
  const tok = tokenFromOAuth(r);
  const info = await makeTikTokApi(net, tok.access).get('/user/info/', { fields: 'open_id,display_name,username,avatar_url' });
  const user = (info.user || {}) as Record<string, string>;
  await saveAccount({
    platform: 'tiktok', external_id: String(user.open_id || r.open_id), name: user.display_name || user.username || 'TikTok',
    username: user.username || null, picture_url: user.avatar_url || null,
    token_expires_at: new Date(Date.now() + Number(r.refresh_expires_in || 31_536_000) * 1000).toISOString(),
  }, JSON.stringify(tok), adminId);
  return [`TikTok: @${user.username || user.display_name}`];
}

// YouTube: o Google só entrega o refresh token com access_type=offline + prompt=consent.
// O refresh não vence sozinho, então token_expires_at fica vazio.
async function connectYouTube(code: string, adminId: string): Promise<string[]> {
  const r = await youtubeOauthToken(net, {
    client_id: YOUTUBE_CLIENT_ID, client_secret: YOUTUBE_CLIENT_SECRET, code, grant_type: 'authorization_code', redirect_uri: REDIRECT_URI,
  });
  const tok = youtubeTokenFromOAuth(r);
  const channel = await myChannel(net, tok.access);
  await saveAccount({
    platform: 'youtube', external_id: channel.id, name: channel.title, username: channel.handle, picture_url: channel.pictureUrl,
    token_expires_at: null,
  }, JSON.stringify(tok), adminId);
  return [`YouTube: ${channel.handle ? `@${channel.handle}` : channel.title}`];
}

// Apaga o nonce e diz se ele ainda existia: o delete é atômico, então o mesmo
// retorno não vale duas vezes.
async function consumeNonce(state: OAuthState): Promise<boolean> {
  if (!state.nonce) return false;
  const { data, error } = await admin.from('marketing_oauth_nonces').delete()
    .eq('nonce', state.nonce).eq('admin_id', state.admin).gte('expires_at', new Date().toISOString())
    .select('nonce');
  if (error) console.error('marketing-oauth nonce:', error.message);
  return !!data?.length;
}

async function handleCallback(url: URL): Promise<Response> {
  // A Meta devolve erros de configuração (ex.: domínio do app) com error_code
  // e sem state. Nada do que vem na URL sem state válido é repetido na tela.
  const metaError = url.searchParams.get('error_description') || url.searchParams.get('error_message');
  const state = await verifyState(TOKEN_KEY, url.searchParams.get('state') || '');
  if (!state || !ADMIN_ORIGINS.includes(state.origin)) {
    if (metaError || url.searchParams.get('error_code')) {
      return back(ADMIN_ORIGINS[0], { erro: 'A rede recusou a conexão. Confira a configuração do app e tente de novo.' });
    }
    return new Response('Link de conexão inválido ou vencido.', { status: 400 });
  }
  if (!await consumeNonce(state)) return back(state.origin, { erro: 'Este link de conexão já foi usado ou venceu. Conecte de novo.' });
  if (url.searchParams.get('error') || metaError) {
    return back(state.origin, { erro: metaError ? metaError.slice(0, 200) : 'Conexão cancelada.' });
  }
  const { data: allowed, error: roleErr } = await admin.rpc('marketing_admin_allowed', { p_admin: state.admin });
  if (roleErr) console.error('marketing-oauth role:', roleErr.message);
  if (allowed !== true) return back(state.origin, { erro: 'Seu perfil não tem a área Marketing.' });
  const code = url.searchParams.get('code') || '';
  if (!code) return back(state.origin, { erro: 'A rede não devolveu o código de acesso.' });
  try {
    const names = state.provider === 'meta'
      ? await connectMeta(code, state.admin)
      : state.provider === 'youtube'
        ? await connectYouTube(code, state.admin)
        : await connectTikTok(code, state.admin);
    await admin.from('admin_audit_log').insert({
      admin_id: state.admin, target_user_id: null, action: 'marketingConnect', details: { provider: state.provider, accounts: names },
    });
    if (!names.length) return back(state.origin, { erro: 'Nenhuma Página encontrada: confira se você é admin da Página e marcou ela no login.' });
    return back(state.origin, { conectado: names.join(' · ') });
  } catch (err) {
    console.error('marketing-oauth:', errorText(err));
    return back(state.origin, { erro: err instanceof PublicError ? errorText(err) : 'Falha ao conectar.' });
  }
}

Deno.serve(async (req) => {
  const url = new URL(req.url);
  if (req.method === 'GET') return handleCallback(url);

  const corsHeaders = corsHeadersFor(req);
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  const callerClient = createClient(SUPABASE_URL, ANON_KEY, {
    global: { headers: { Authorization: req.headers.get('Authorization') || '' } },
  });
  const { data: userRes } = await callerClient.auth.getUser();
  if (!userRes?.user) return json({ error: 'Não autenticado.' }, 401);
  const { data: can } = await callerClient.rpc('admin_can', { area: 'marketing' });
  if (can !== true) return json({ error: 'Seu perfil não tem a área Marketing.' }, 403);

  const origin = req.headers.get('origin') || '';
  if (!ADMIN_ORIGINS.includes(origin)) return json({ error: 'Origem não permitida.' }, 400);
  const { provider } = await req.json().catch(() => ({})) as { provider?: string };
  if (provider !== 'meta' && provider !== 'tiktok' && provider !== 'youtube') return json({ error: 'Rede inválida.' }, 400);

  const missing = [
    !TOKEN_KEY && 'MARKETING_TOKEN_KEY',
    provider === 'meta' && !META_APP_ID && 'META_APP_ID',
    provider === 'meta' && !META_APP_SECRET && 'META_APP_SECRET',
    provider === 'tiktok' && !TIKTOK_CLIENT_KEY && 'TIKTOK_CLIENT_KEY',
    provider === 'tiktok' && !TIKTOK_CLIENT_SECRET && 'TIKTOK_CLIENT_SECRET',
    provider === 'youtube' && !YOUTUBE_CLIENT_ID && 'YOUTUBE_CLIENT_ID',
    provider === 'youtube' && !YOUTUBE_CLIENT_SECRET && 'YOUTUBE_CLIENT_SECRET',
  ].filter(Boolean);
  if (missing.length) return json({ error: `Falta configurar nas Edge Functions: ${missing.join(', ')}.`, missing }, 503);

  const state: OAuthState = { admin: userRes.user.id, provider, origin, exp: Date.now() + 10 * 60_000, nonce: crypto.randomUUID() };
  await admin.from('marketing_oauth_nonces').delete().lt('expires_at', new Date().toISOString());
  const { error: nonceErr } = await admin.from('marketing_oauth_nonces')
    .insert({ nonce: state.nonce, admin_id: state.admin, expires_at: new Date(state.exp).toISOString() });
  if (nonceErr) {
    console.error('marketing-oauth nonce:', nonceErr.message);
    return json({ error: 'Não foi possível iniciar a conexão agora.' }, 500);
  }
  const signed = await signState(TOKEN_KEY, state);
  const loginUrl = provider === 'meta'
    ? `https://www.facebook.com/${GRAPH_VERSION}/dialog/oauth?${new URLSearchParams({
      client_id: META_APP_ID, redirect_uri: REDIRECT_URI, state: signed, response_type: 'code',
      ...(META_LOGIN_CONFIG_ID ? { config_id: META_LOGIN_CONFIG_ID } : { scope: META_SCOPES.join(',') }),
    })}`
    : provider === 'youtube'
      ? `${YOUTUBE_AUTHORIZE}?${new URLSearchParams({
        client_id: YOUTUBE_CLIENT_ID, redirect_uri: REDIRECT_URI, state: signed, response_type: 'code', scope: YOUTUBE_SCOPES.join(' '),
        access_type: 'offline', prompt: 'consent', include_granted_scopes: 'false',
      })}`
      : `${TIKTOK_AUTHORIZE}?${new URLSearchParams({
        client_key: TIKTOK_CLIENT_KEY, redirect_uri: REDIRECT_URI, state: signed, response_type: 'code', scope: TIKTOK_SCOPES.join(','),
      })}`;
  return json({ url: loginUrl });
});
