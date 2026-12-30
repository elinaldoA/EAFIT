// Marketing (painel → Marketing): publica nas redes conectadas, traz os
// comentários e responde. Duas portas:
//
//   cron (header x-cron-secret, ver 20261222010000_marketing.sql)
//     { job: 'publish' }  alvos vencidos da fila (agendados e containers em processamento)
//     { job: 'sync' }     comentários de todas as contas e, se ligada, a resposta automática
//     { job: 'cleanup' }  apaga do painel o que já foi publicado (e a mídia sem uso)
//     { job: 'metrics' }  desempenho dos últimos posts de cada conta (Marketing → Resultados)
//     { job: 'refresh' }  renova token do TikTok perto de vencer
//   admin logado com a área 'marketing'
//     { action: 'run', postId }                 publica já (o painel chama logo após criar o post)
//     { action: 'sync' }                        atualiza comentários agora
//     { action: 'metrics' }                     atualiza o desempenho dos posts agora
//     { action: 'reply', commentId, text }      responde um comentário
//     { action: 'hide', commentId, hidden }     oculta/mostra um comentário
//     { action: 'delete', postId }              apaga o post nas redes e, dando tudo certo, do painel
//                                               (post publicado pede o código do autenticador recente)
//     { action: 'edit', postId, caption }       muda a legenda do post publicado (só o Facebook deixa)
//     { action: 'deleteExternal', accountId, externalId }  apaga um post feito direto na rede (lista de Resultados)
//     { action: 'editExternal', accountId, externalId, caption }  muda a legenda de um post do Facebook feito direto na rede
//     { action: 'ads', days }                   anúncios (posts promovidos), só leitura
//     (YouTube: publica e apaga; sem stories, comentários, métricas nem edição de legenda)
//     { action: 'disconnect', accountId }       desconecta a conta (última Página: revoga o acesso na Meta)
//     { action: 'tiktokCreator', accountId }    dados da conta TikTok para a tela de publicar (regra do TikTok)
//
// Verify JWT desligado por causa do cron; o admin é conferido aqui (JWT + admin_can).
import { createClient } from 'npm:@supabase/supabase-js@2';
import { corsHeadersFor } from '../_shared/cors.ts';
import { CRON_SECRET_HEADER, isAuthorizedCronRequest } from '../_shared/cronAuth.ts';
import {
  type Account, baseFor, checkPost, continuePublish, decryptToken, deletePublished, editPublished, encryptToken, fetchAds, fetchComments, fetchMetrics, GraphError, makeApi,
  type Media, type Post, replyToComment, setCommentHidden, startPublish, type Step, tiktokVersion, trackedCaption, safeFetch,
} from '../_shared/marketing.ts';
import { decide, type ReplyRule } from '../_shared/autoReply.ts';
import { continueTikTok, creatorInfo, makeTikTokApi, oauthToken, parseToken, startTikTok, tokenFromOAuth } from '../_shared/tiktok.ts';
import {
  deleteYouTube, oauthToken as youtubeOauthToken, parseToken as parseYouTubeToken, publishYouTube, tokenFromOAuth as youtubeTokenFromOAuth,
} from '../_shared/youtube.ts';
import { errorText, PublicError, publicMessage } from '../_shared/errors.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY')!;
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const CRON_SECRET = Deno.env.get('CRON_SECRET');
const TOKEN_KEY = Deno.env.get('MARKETING_TOKEN_KEY') || '';
const TIKTOK_CLIENT_KEY = Deno.env.get('TIKTOK_CLIENT_KEY') || '';
const TIKTOK_CLIENT_SECRET = Deno.env.get('TIKTOK_CLIENT_SECRET') || '';
// Só depois da auditoria do app no TikTok: antes disso ele aceita apenas posts privados.
const TIKTOK_PUBLIC_POSTS = Deno.env.get('TIKTOK_PUBLIC_POSTS') === 'true';
const YOUTUBE_CLIENT_ID = Deno.env.get('YOUTUBE_CLIENT_ID') || '';
const YOUTUBE_CLIENT_SECRET = Deno.env.get('YOUTUBE_CLIENT_SECRET') || '';
// Só depois da auditoria do projeto no Google: antes disso o YouTube trava os vídeos como privados.
const YOUTUBE_PUBLIC_POSTS = Deno.env.get('YOUTUBE_PUBLIC_POSTS') === 'true';

// ~30 min de espera (a cada 30 s) para a rede processar um vídeo.
const MAX_ATTEMPTS = 60;

const db = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);

type AccountRow = Account & { status: string; token_expires_at: string | null };
type Loaded = { account: AccountRow; token: string };

// Sem tokens (ver _shared/errors.ts): vai para o log, o banco e o painel.
const errMsg = errorText;
// Chamadas às redes: erro de rede vira mensagem fixa.
const net = safeFetch((input, init) => fetch(input, init));

async function loadAccount(id: string): Promise<Loaded> {
  const { data, error } = await db.from('marketing_accounts')
    .select('id, platform, external_id, username, status, token_expires_at, marketing_tokens(token_enc)')
    .eq('id', id).single();
  if (error || !data) throw new PublicError('Conta não encontrada (foi desconectada?).');
  const tok = data.marketing_tokens as unknown as { token_enc: string } | { token_enc: string }[] | null;
  const enc = Array.isArray(tok) ? tok[0]?.token_enc : tok?.token_enc;
  if (!enc) throw new PublicError('Conta sem token: reconecte em Marketing → Contas.');
  const account = data as unknown as AccountRow;
  const stored = await decryptToken(TOKEN_KEY, enc);
  if (account.platform === 'youtube') {
    // YouTube: o acesso vale 1 h; renova com o refresh token (que não vence) quando falta pouco.
    const yt = parseYouTubeToken(stored);
    if (yt.accessExp > Date.now() + 5 * 60_000) return { account, token: yt.access };
    try {
      return { account, token: await renewYouTube(id, yt.refresh) };
    } catch (err) {
      await handleGraphError(id, err);
      throw err;
    }
  }
  if (account.platform !== 'tiktok') return { account, token: stored };
  // TikTok: o acesso vale 24 h; renova com o refresh token quando falta pouco.
  const tiktok = parseToken(stored);
  if (tiktok.accessExp > Date.now() + 5 * 60_000) return { account, token: tiktok.access };
  try {
    return { account, token: await renewTikTok(id, tiktok.refresh) };
  } catch (err) {
    await handleGraphError(id, err);
    throw err;
  }
}

async function renewTikTok(accountId: string, refresh: string): Promise<string> {
  const r = await oauthToken(net, {
    client_key: TIKTOK_CLIENT_KEY, client_secret: TIKTOK_CLIENT_SECRET, grant_type: 'refresh_token', refresh_token: refresh,
  });
  const tok = tokenFromOAuth(r);
  await db.from('marketing_tokens').update({
    token_enc: await encryptToken(TOKEN_KEY, JSON.stringify(tok)), updated_at: new Date().toISOString(),
  }).eq('account_id', accountId);
  await db.from('marketing_accounts').update({
    token_expires_at: new Date(Date.now() + Number(r.refresh_expires_in || 31_536_000) * 1000).toISOString(),
  }).eq('id', accountId);
  return tok.access;
}

async function renewYouTube(accountId: string, refresh: string): Promise<string> {
  const r = await youtubeOauthToken(net, {
    client_id: YOUTUBE_CLIENT_ID, client_secret: YOUTUBE_CLIENT_SECRET, grant_type: 'refresh_token', refresh_token: refresh,
  });
  const tok = youtubeTokenFromOAuth(r, Date.now(), refresh);
  await db.from('marketing_tokens').update({
    token_enc: await encryptToken(TOKEN_KEY, JSON.stringify(tok)), updated_at: new Date().toISOString(),
  }).eq('account_id', accountId);
  return tok.access;
}

async function markReconnect(accountId: string, detail: string) {
  await db.from('marketing_accounts').update({ status: 'reconnect', status_detail: detail.slice(0, 300) }).eq('id', accountId);
}

// Guarda o erro e, se for token inválido, já marca a conta para reconectar.
async function handleGraphError(accountId: string, err: unknown) {
  if (err instanceof GraphError && err.needsReconnect) await markReconnect(accountId, err.message);
}

// ---------- publicação ----------

type TargetRow = { id: string; post_id: string; account_id: string; status: string; container_id: string | null; attempts: number };

async function processTarget(t: TargetRow, posts: Map<string, Post>): Promise<{ id: string; status: string; error?: string }> {
  const finish = async (patch: Record<string, unknown>) => {
    const { error } = await db.from('marketing_post_targets').update({ ...patch, locked_until: null, updated_at: new Date().toISOString() }).eq('id', t.id);
    if (error) console.error('marketing target update error:', t.id, error.message);
    return { id: t.id, status: String(patch.status || t.status), error: patch.error as string | undefined };
  };

  // Toda execução que termina tira o alvo de 'pending' (e "tentar de novo" zera
  // attempts). Reservado outra vez ainda 'pending' = a anterior caiu ou não
  // gravou o resultado, talvez depois de publicar: não publica de novo sozinho.
  if (t.status === 'pending' && t.attempts > 1) {
    return finish({ status: 'failed', error: 'A publicação foi interrompida e pode já ter saído. Confira na rede antes de tentar de novo.' });
  }

  let post = posts.get(t.post_id);
  if (!post) {
    const { data } = await db.from('marketing_posts').select('id, caption, media, format, tiktok').eq('id', t.post_id).single();
    if (!data) return finish({ status: 'failed', error: 'Post apagado.' });
    post = {
      id: data.id, caption: data.caption || '', media: (data.media || []) as Media[], format: data.format === 'story' ? 'story' : 'feed',
      tiktok: data.tiktok as Post['tiktok'],
    };
    posts.set(t.post_id, post);
  }

  let loaded: Loaded;
  try {
    loaded = await loadAccount(t.account_id);
  } catch (err) {
    return finish({ status: 'failed', error: errMsg(err) });
  }
  const { account, token } = loaded;
  if (account.status !== 'ok') return finish({ status: 'failed', error: 'Conta precisa ser reconectada (Marketing → Contas).' });
  const invalid = checkPost(account.platform, post);
  if (invalid) return finish({ status: 'failed', error: invalid });
  if (t.attempts > MAX_ATTEMPTS) return finish({ status: 'failed', error: 'A rede demorou demais para processar a mídia. Tente de novo.' });

  try {
    let step: Step;
    if (account.platform === 'tiktok') {
      const tk = makeTikTokApi(net, token);
      step = t.container_id
        ? await continueTikTok(tk, account.username, t.container_id, TIKTOK_PUBLIC_POSTS)
        : await startTikTok(tk, net, tiktokVersion(post), TIKTOK_PUBLIC_POSTS);
    } else if (account.platform === 'youtube') {
      step = await publishYouTube(token, net, post, YOUTUBE_PUBLIC_POSTS);
    } else {
      const api = makeApi(fetch, baseFor(account.platform), token);
      const out = { ...post, caption: trackedCaption(account.platform, post) };
      step = t.container_id
        ? await continuePublish(api, account, out, t.container_id)
        : await startPublish(api, account, out);
    }
    if (step.state === 'processing') {
      return finish({
        status: 'processing', container_id: step.containerId,
        run_after: new Date(Date.now() + step.retryInSec * 1000).toISOString(),
      });
    }
    return finish({
      status: 'published', external_id: step.externalId, permalink: step.permalink, error: step.note ?? null,
      published_at: new Date().toISOString(),
    });
  } catch (err) {
    await handleGraphError(account.id, err);
    return finish({ status: 'failed', error: errMsg(err) });
  }
}

// Reserva um alvo de cada vez: a reserva vale 5 min e, pegando vários de uma
// vez, os últimos da fila a perderiam e outra execução publicaria de novo. Passado
// o tempo da rodada, o resto fica para o próximo minuto.
const QUEUE_LIMIT = 20;
const QUEUE_BUDGET_MS = 100_000;

async function runQueue(postId: string | null) {
  const startedAt = Date.now();
  const posts = new Map<string, Post>();
  const results = [];
  while (results.length < QUEUE_LIMIT && Date.now() - startedAt < QUEUE_BUDGET_MS) {
    const { data, error } = await db.rpc('marketing_claim_targets', { p_post: postId, p_limit: 1 });
    if (error) throw error;
    const [target] = (data || []) as TargetRow[];
    if (!target) break;
    results.push(await processTarget(target, posts));
  }
  return results;
}

// ---------- exclusão ----------

type DeleteResult = { target: string; ok: boolean; error?: string };

// Apaga onde já saiu, descarta o que ainda está na fila e só remove o post do
// painel quando nada falhou; o que falhar fica no painel com o motivo.
type EditResult = { target: string; ok: boolean; error?: string };

// Muda a legenda nas redes que deixam (Facebook). O texto do painel só muda se todas
// as redes publicadas aceitaram; senão fica o antigo e o resultado diz quem não mudou.
async function editPost(postId: string, caption: string): Promise<{ changed: boolean; results: EditResult[] }> {
  const { data: post, error: postErr } = await db.from('marketing_posts').select('id, media, format').eq('id', postId).single();
  if (postErr || !post) throw new PublicError('Post não encontrado.');
  if (post.format === 'story') throw new PublicError('Story não tem legenda.');
  const { data: targets, error } = await db.from('marketing_post_targets')
    .select('id, account_id, status, external_id').eq('post_id', postId).eq('status', 'published');
  if (error) throw error;
  const live = (targets || []).filter((t) => t.external_id);
  if (!live.length) throw new PublicError('Este post ainda não foi publicado em nenhuma rede.');
  const isVideo = Array.isArray(post.media) && (post.media as Media[])[0]?.type === 'video';

  const results: EditResult[] = [];
  for (const t of live) {
    try {
      const { account, token } = await loadAccount(t.account_id);
      await editPublished(makeApi(fetch, baseFor(account.platform), token), account, t.external_id!, trackedCaption(account.platform, { id: postId, caption, format: 'feed' }), isVideo);
      results.push({ target: t.id, ok: true });
    } catch (err) {
      await handleGraphError(t.account_id, err);
      results.push({ target: t.id, ok: false, error: errMsg(err) });
    }
  }
  const changed = results.every((r) => r.ok);
  if (changed) await db.from('marketing_posts').update({ caption }).eq('id', postId);
  return { changed, results };
}

// Post feito direto no app da rede: só existe em marketing_post_metrics (a lista de Resultados).
async function loadExternal(accountId: string, externalId: string) {
  const { data, error } = await db.from('marketing_post_metrics').select('kind')
    .eq('account_id', accountId).eq('external_id', externalId).single();
  if (error || !data) throw new PublicError('Post não encontrado nos resultados. Atualize as métricas e tente de novo.');
  return { kind: String(data.kind), ...(await loadAccount(accountId)) };
}

async function deletePost(postId: string): Promise<{ removed: boolean; results: DeleteResult[] }> {
  const { data: targets, error } = await db.from('marketing_post_targets')
    .select('id, account_id, status, external_id, locked_until').eq('post_id', postId);
  if (error) throw error;
  if ((targets || []).some((t) => t.locked_until && new Date(t.locked_until) > new Date())) {
    throw new PublicError('Este post está sendo publicado agora. Tente de novo em instantes.');
  }

  const results: DeleteResult[] = [];
  for (const t of targets || []) {
    if (t.status !== 'published' || !t.external_id) {
      await db.from('marketing_post_targets').delete().eq('id', t.id);
      results.push({ target: t.id, ok: true });
      continue;
    }
    // O TikTok não tem API de exclusão: some do painel, mas o vídeo fica lá.
    const { data: acc } = await db.from('marketing_accounts').select('platform').eq('id', t.account_id).single();
    if (acc?.platform === 'tiktok') {
      await db.from('marketing_post_targets').delete().eq('id', t.id);
      results.push({ target: t.id, ok: false, error: 'O TikTok não deixa apagar pela API: apague o vídeo no app do TikTok.' });
      continue;
    }
    try {
      const { account, token } = await loadAccount(t.account_id);
      if (account.platform === 'youtube') await deleteYouTube(token, net, t.external_id);
      else await deletePublished(makeApi(fetch, baseFor(account.platform), token), t.external_id);
      await db.from('marketing_comments').delete().eq('account_id', t.account_id).eq('post_external_id', t.external_id);
      await db.from('marketing_post_targets').delete().eq('id', t.id);
      results.push({ target: t.id, ok: true });
    } catch (err) {
      await handleGraphError(t.account_id, err);
      const msg = `Não deu para excluir: ${errMsg(err)}`;
      await db.from('marketing_post_targets').update({ error: msg.slice(0, 500), updated_at: new Date().toISOString() }).eq('id', t.id);
      results.push({ target: t.id, ok: false, error: msg });
    }
  }

  const removed = results.every((r) => r.ok);
  if (removed) await db.from('marketing_posts').delete().eq('id', postId);
  return { removed, results };
}

// ---------- limpeza ----------

const STORAGE_PUBLIC = '/storage/v1/object/public/marketing-media/';

// Postou, apagou: o banco tira os posts publicados do painel (nas redes eles ficam) e
// aqui saem os arquivos que só eles usavam.
async function cleanupPublished() {
  const { data, error } = await db.rpc('marketing_purge_published');
  if (error) throw error;
  const { removed, unused } = data as { removed: number; unused: string[] };
  const paths = unused.filter((u) => u.includes(STORAGE_PUBLIC)).map((u) => decodeURIComponent(u.split(STORAGE_PUBLIC)[1]));
  if (paths.length) {
    const { error: rowErr } = await db.from('marketing_media').delete().in('storage_path', paths);
    if (rowErr) throw rowErr;
    const { error: fileErr } = await db.storage.from('marketing-media').remove(paths);
    if (fileErr) throw fileErr;
  }
  return { removed, files: paths.length };
}

// ---------- comentários ----------

async function syncComments() {
  // TikTok e YouTube não têm leitura de comentários pelo painel.
  const { data: accounts } = await db.from('marketing_accounts').select('id').eq('status', 'ok').not('platform', 'in', '(tiktok,youtube)');
  const out: { account: string; comments?: number; error?: string }[] = [];
  for (const { id } of accounts || []) {
    try {
      const { account, token } = await loadAccount(id);
      const rows = await fetchComments(makeApi(fetch, baseFor(account.platform), token), account);
      const { data: n, error } = await db.rpc('marketing_upsert_comments', { p_account: id, p_rows: rows });
      if (error) throw error;
      out.push({ account: id, comments: Number(n) || 0 });
    } catch (err) {
      await handleGraphError(id, err);
      out.push({ account: id, error: errMsg(err) });
    }
  }
  return out;
}

// ---------- resposta automática ----------

// Teto por rodada (a cada 15 min) e por dia, para nunca parecer spam.
const AUTO_PER_RUN = 10;
const AUTO_PER_DAY = 60;

type PendingComment = { id: string; account_id: string; external_id: string; post_external_id: string | null; author: string | null; text: string };

async function autoReply() {
  const out = { sent: 0, review: 0, failed: 0 };
  const { data: config } = await db.from('marketing_auto_reply').select('enabled, enabled_at').maybeSingle();
  if (!config?.enabled || !config.enabled_at) return out;

  const day = new Date(Date.now() - 86_400_000).toISOString();
  const { count } = await db.from('marketing_comments').select('id', { count: 'exact', head: true })
    .eq('auto_state', 'sent').gte('replied_at', day);
  let room = Math.min(AUTO_PER_RUN, AUTO_PER_DAY - (count || 0));

  // Só o que chegou depois de ligar e há no máximo 48 h.
  const since = new Date(Math.max(Date.parse(config.enabled_at), Date.now() - 2 * 86_400_000)).toISOString();
  const [{ data: rules }, { data: pending }] = await Promise.all([
    db.from('marketing_reply_rules').select('id, keywords, replies, emoji_only, praise, active').order('position'),
    db.from('marketing_comments').select('id, account_id, external_id, post_external_id, author, text')
      .is('auto_state', null).eq('answered', false).eq('hidden', false).gte('commented_at', since)
      .order('commented_at').limit(100),
  ]);

  const accounts = new Map<string, Loaded>();
  const broken = new Set<string>();
  for (const c of (pending || []) as PendingComment[]) {
    if (broken.has(c.account_id)) continue;
    try {
      if (!accounts.has(c.account_id)) accounts.set(c.account_id, await loadAccount(c.account_id));
    } catch (err) {
      console.error('marketing auto-reply:', errMsg(err));
      broken.add(c.account_id);
      continue;
    }
    const { account, token } = accounts.get(c.account_id)!;
    let decision = decide({ id: c.external_id, text: c.text, author: c.author, platform: account.platform }, (rules || []) as ReplyRule[]);

    // Uma resposta automática por pessoa em cada post.
    if (decision.action === 'reply') {
      const { count: before } = await db.from('marketing_comments').select('id', { count: 'exact', head: true })
        .eq('account_id', c.account_id).eq('post_external_id', c.post_external_id ?? '').eq('author', c.author ?? '').eq('auto_state', 'sent');
      if (before) decision = { action: 'review', reason: 'essa pessoa já recebeu resposta automática neste post' };
    }
    if (decision.action === 'review') {
      await db.from('marketing_comments').update({ auto_state: 'review', auto_reason: decision.reason }).eq('id', c.id).is('auto_state', null);
      out.review++;
      continue;
    }
    if (room <= 0) continue; // fica para a próxima rodada

    // Reserva antes de enviar: duas rodadas juntas não respondem duas vezes.
    const { data: claimed } = await db.from('marketing_comments').update({ auto_state: 'sending' })
      .eq('id', c.id).is('auto_state', null).eq('answered', false).select('id');
    if (!claimed?.length) continue;
    room--;
    try {
      await replyToComment(makeApi(fetch, baseFor(account.platform), token), account, c.external_id, decision.text);
      await db.from('marketing_comments').update({
        auto_state: 'sent', auto_reason: null, answered: true, reply_text: decision.text, replied_at: new Date().toISOString(),
      }).eq('id', c.id);
      out.sent++;
    } catch (err) {
      // Não tenta de novo: a rede pode ter publicado mesmo devolvendo erro.
      await handleGraphError(account.id, err);
      await db.from('marketing_comments').update({ auto_state: 'failed', auto_reason: errMsg(err).slice(0, 200) }).eq('id', c.id);
      broken.add(c.account_id);
      out.failed++;
    }
  }
  return out;
}

// Desempenho dos últimos posts de cada conta. Falha numa conta não derruba as outras.
async function syncMetrics() {
  const { data: accounts } = await db.from('marketing_accounts').select('id').eq('status', 'ok').not('platform', 'in', '(tiktok,youtube)');
  const out: { account: string; posts?: number; error?: string; insightsError?: string }[] = [];
  for (const { id } of accounts || []) {
    try {
      const { account, token } = await loadAccount(id);
      const diag: { insightsError?: string } = {};
      const rows = await fetchMetrics(makeApi(fetch, baseFor(account.platform), token), account, diag);
      const { data: n, error } = await db.rpc('marketing_upsert_metrics', { p_account: id, p_rows: rows });
      if (error) throw error;
      await db.from('marketing_accounts').update({ metrics_note: diag.insightsError?.slice(0, 300) ?? null }).eq('id', id);
      out.push({ account: id, posts: Number(n) || 0, ...(diag.insightsError ? { insightsError: diag.insightsError } : {}) });
    } catch (err) {
      await handleGraphError(id, err);
      out.push({ account: id, error: errMsg(err) });
    }
  }
  return out;
}

// Posts promovidos: lê os anúncios de cada conta de anúncios conectada (token de usuário
// com ads_read). Falha numa conta não derruba as outras.
async function loadAds(days: number) {
  const { data } = await db.from('marketing_ad_accounts').select('id, name, currency, token_enc').order('name');
  const accounts: { id: string; name: string; currency: string; error?: string }[] = [];
  const ads: (Awaited<ReturnType<typeof fetchAds>>[number] & { account: string })[] = [];
  for (const a of data || []) {
    try {
      const rows = await fetchAds(makeApi(fetch, baseFor('facebook'), await decryptToken(TOKEN_KEY, a.token_enc)), a.id, days);
      accounts.push({ id: a.id, name: a.name, currency: a.currency });
      for (const r of rows) ads.push({ ...r, account: a.id });
    } catch (err) {
      const msg = err instanceof GraphError && err.needsReconnect
        ? 'Acesso vencido: reconecte o Facebook em Marketing -> Contas.'
        : errMsg(err);
      accounts.push({ id: a.id, name: a.name, currency: a.currency, error: msg });
    }
  }
  return { accounts, ads };
}

async function loadComment(commentId: string) {
  const { data, error } = await db.from('marketing_comments').select('id, account_id, external_id').eq('id', commentId).single();
  if (error || !data) throw new PublicError('Comentário não encontrado.');
  return { comment: data, ...(await loadAccount(data.account_id)) };
}

// ---------- tokens ----------

async function refreshTokens() {
  const soon = new Date(Date.now() + 15 * 86_400_000).toISOString();
  const { data: accounts } = await db.from('marketing_accounts').select('id')
    .eq('platform', 'tiktok').eq('status', 'ok').lt('token_expires_at', soon);
  let refreshed = 0;
  for (const { id } of accounts || []) {
    try {
      const { data } = await db.from('marketing_tokens').select('token_enc').eq('account_id', id).single();
      await renewTikTok(id, parseToken(await decryptToken(TOKEN_KEY, String(data?.token_enc))).refresh);
      refreshed++;
    } catch (err) {
      await markReconnect(id, `Não deu para renovar o acesso: ${errMsg(err)}`);
    }
  }
  return { refreshed };
}

// ---------- desconexão ----------

// Saindo a última Página, o acesso do app na Meta é revogado. Só o token de
// usuário revoga, e ele só fica guardado nas contas de anúncios. null = esta
// desconexão não é caso de revogar.
async function metaUserTokensIfLastPage(accountId: string): Promise<string[] | null> {
  const { data: pages, error } = await db.from('marketing_accounts').select('id').eq('platform', 'facebook');
  if (error) throw error;
  if (!pages?.length || pages.some((p) => p.id !== accountId)) return null;
  const { data: ads, error: adsErr } = await db.from('marketing_ad_accounts').select('token_enc');
  if (adsErr) throw adsErr;
  const tokens = new Set<string>();
  for (const a of ads || []) {
    try {
      tokens.add(await decryptToken(TOKEN_KEY, a.token_enc));
    } catch (err) {
      console.error('marketing disconnect:', errMsg(err));
    }
  }
  return [...tokens];
}

async function revokeMeta(tokens: string[]): Promise<boolean> {
  let revoked = false;
  for (const token of tokens) {
    try {
      await makeApi(net, baseFor('facebook'), token).del('/me/permissions');
      revoked = true;
    } catch (err) {
      console.error('marketing revoke:', errMsg(err));
    }
  }
  return revoked;
}

// ---------- entrada ----------

Deno.serve(async (req) => {
  const corsHeaders = corsHeadersFor(req);
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  if (!TOKEN_KEY) return json({ error: 'Falta configurar MARKETING_TOKEN_KEY nas Edge Functions.' }, 503);

  const body = await req.json().catch(() => ({})) as Record<string, unknown>;

  if (req.headers.has(CRON_SECRET_HEADER)) {
    if (!isAuthorizedCronRequest(req, CRON_SECRET)) return new Response('Unauthorized', { status: 401 });
    try {
      if (body.job === 'publish') return json({ results: await runQueue(null) });
      if (body.job === 'sync') return json({ results: await syncComments(), auto: await autoReply() });
      if (body.job === 'metrics') return json({ results: await syncMetrics() });
      if (body.job === 'refresh') return json(await refreshTokens());
      if (body.job === 'cleanup') return json(await cleanupPublished());
      return json({ error: 'Job inválido.' }, 400);
    } catch (err) {
      console.error('marketing cron:', errMsg(err));
      return json({ error: publicMessage(err) }, 500);
    }
  }

  const callerClient = createClient(SUPABASE_URL, ANON_KEY, {
    global: { headers: { Authorization: req.headers.get('Authorization') || '' } },
  });
  const { data: userRes } = await callerClient.auth.getUser();
  if (!userRes?.user) return json({ error: 'Não autenticado.' }, 401);
  const { data: can } = await callerClient.rpc('admin_can', { area: 'marketing' });
  if (can !== true) return json({ error: 'Seu perfil não tem a área Marketing.' }, 403);
  const adminId = userRes.user.id;
  const audit = (action: string, details: Record<string, unknown>) =>
    db.from('admin_audit_log').insert({ admin_id: adminId, target_user_id: null, action, details });

  try {
    switch (body.action) {
      case 'run': {
        if (typeof body.postId !== 'string') return json({ error: 'Falta postId.' }, 400);
        return json({ results: await runQueue(body.postId) });
      }
      case 'sync':
        return json({ results: await syncComments() });
      case 'metrics':
        return json({ results: await syncMetrics() });
      case 'ads': {
        const days = [7, 30, 90].includes(Number(body.days)) ? Number(body.days) : 30;
        return json(await loadAds(days));
      }
      case 'edit': {
        if (typeof body.postId !== 'string') return json({ error: 'Falta postId.' }, 400);
        const caption = String(body.caption ?? '').trim();
        if (!caption) return json({ error: 'Escreva a legenda.' }, 400);
        const out = await editPost(body.postId, caption);
        await audit('marketingEditPost', { post: body.postId, changed: out.changed, failed: out.results.filter((r) => !r.ok).length });
        return json(out);
      }
      case 'deleteExternal': {
        if (typeof body.accountId !== 'string' || typeof body.externalId !== 'string') return json({ error: 'Faltam dados do post.' }, 400);
        // Apagar na rede não tem volta: exige o código do autenticador recente (ver
        // recent_mfa no banco), como as outras ações destrutivas do painel.
        const { error: mfaErr } = await callerClient.rpc('require_recent_mfa');
        if (mfaErr) return json({ error: 'reauth_required: confirme o código do autenticador e tente de novo' }, 403);
        const { account, token } = await loadExternal(body.accountId, body.externalId);
        try {
          await deletePublished(makeApi(fetch, baseFor(account.platform), token), body.externalId);
        } catch (err) {
          await handleGraphError(account.id, err);
          throw err;
        }
        await db.from('marketing_comments').delete().eq('account_id', account.id).eq('post_external_id', body.externalId);
        await db.from('marketing_post_metrics').delete().eq('account_id', account.id).eq('external_id', body.externalId);
        await audit('marketingDeleteExternal', { account: account.id, post: body.externalId });
        return json({ removed: true });
      }
      case 'editExternal': {
        if (typeof body.accountId !== 'string' || typeof body.externalId !== 'string') return json({ error: 'Faltam dados do post.' }, 400);
        const caption = String(body.caption ?? '').trim();
        if (!caption) return json({ error: 'Escreva a legenda.' }, 400);
        const { account, token, kind } = await loadExternal(body.accountId, body.externalId);
        try {
          await editPublished(makeApi(fetch, baseFor(account.platform), token), account, body.externalId, caption, kind === 'video');
        } catch (err) {
          await handleGraphError(account.id, err);
          throw err;
        }
        await db.from('marketing_post_metrics').update({ caption: caption.slice(0, 2200) })
          .eq('account_id', account.id).eq('external_id', body.externalId);
        await audit('marketingEditExternal', { account: account.id, post: body.externalId });
        return json({ changed: true });
      }
      case 'delete': {
        if (typeof body.postId !== 'string') return json({ error: 'Falta postId.' }, 400);
        // Post que já saiu some das redes: mesma exigência do 'deleteExternal'.
        const { data: live, error: liveErr } = await db.from('marketing_post_targets')
          .select('id').eq('post_id', body.postId).eq('status', 'published').limit(1);
        if (liveErr) throw liveErr;
        if (live?.length) {
          const { error: mfaErr } = await callerClient.rpc('require_recent_mfa');
          if (mfaErr) return json({ error: 'reauth_required: confirme o código do autenticador e tente de novo' }, 403);
        }
        const out = await deletePost(body.postId);
        await audit('marketingDeletePost', { post: body.postId, removed: out.removed, failed: out.results.filter((r) => !r.ok).length });
        return json(out);
      }
      case 'reply': {
        const text = String(body.text || '').trim();
        if (!text) return json({ error: 'Escreva a resposta.' }, 400);
        if (text.length > 2000) return json({ error: 'Resposta passa de 2.000 caracteres.' }, 400);
        const { comment, account, token } = await loadComment(String(body.commentId || ''));
        try {
          await replyToComment(makeApi(fetch, baseFor(account.platform), token), account, comment.external_id, text);
        } catch (err) {
          await handleGraphError(account.id, err);
          throw err;
        }
        await db.from('marketing_comments').update({
          answered: true, reply_text: text, replied_at: new Date().toISOString(), replied_by: adminId,
        }).eq('id', comment.id);
        await audit('marketingReply', { comment: comment.id, platform: account.platform, text: text.slice(0, 200) });
        return json({ ok: true });
      }
      case 'hide': {
        const hidden = body.hidden === true;
        const { comment, account, token } = await loadComment(String(body.commentId || ''));
        try {
          await setCommentHidden(makeApi(fetch, baseFor(account.platform), token), account, comment.external_id, hidden);
        } catch (err) {
          await handleGraphError(account.id, err);
          throw err;
        }
        await db.from('marketing_comments').update({ hidden }).eq('id', comment.id);
        await audit(hidden ? 'marketingHideComment' : 'marketingShowComment', { comment: comment.id, platform: account.platform });
        return json({ ok: true });
      }
      case 'disconnect': {
        if (typeof body.accountId !== 'string') return json({ error: 'Falta accountId.' }, 400);
        const tokens = await metaUserTokensIfLastPage(body.accountId);
        // A RPC confere a área e grava a auditoria; o banco tira as contas de anúncios.
        const { error } = await callerClient.rpc('marketing_disconnect', { p_account: body.accountId });
        if (error) throw error;
        return json({ ok: true, revoked: tokens === null ? null : await revokeMeta(tokens) });
      }
      case 'tiktokCreator': {
        const { account, token } = await loadAccount(String(body.accountId || ''));
        if (account.platform !== 'tiktok') return json({ error: 'Conta não é do TikTok.' }, 400);
        try {
          return json({ creator: await creatorInfo(makeTikTokApi(net, token)), publicPosts: TIKTOK_PUBLIC_POSTS });
        } catch (err) {
          await handleGraphError(account.id, err);
          throw err;
        }
      }
      default:
        return json({ error: 'Ação inválida.' }, 400);
    }
  } catch (err) {
    console.error('marketing:', errMsg(err));
    return json({ error: publicMessage(err) }, 502);
  }
});
