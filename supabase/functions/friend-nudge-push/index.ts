// Push para o amigo cutucado. A cutucada já foi validada e gravada pela RPC nudge_friend (feita pelo
// app antes desta chamada). O destinatário e o texto NÃO vêm do corpo: a função pega a última cutucada
// do próprio chamador nos últimos 2 minutos que ainda não foi enviada e a marca como enviada
// (uma cutucada, um push). Respeita o horário silencioso de quem recebe.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { configureVapid, sendWebPushAll } from '../_shared/webpush.ts';
import { GENERIC_ERROR } from '../_shared/errors.ts';
import { corsHeadersFor } from '../_shared/cors.ts';
import { levelAllows, type NotifyLevel } from '../_shared/notifyLevel.ts';
import { loadLangs } from '../_shared/lang.ts';
import { isQuietHour, type Quiet } from '../_shared/quietHours.ts';
import { nudgeName, nudgePush, nudgeTag } from '../_shared/friendNudge.ts';
import { sportOf } from '../_shared/sport.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY')!;
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

configureVapid();

Deno.serve(async (req) => {
  const corsHeaders = corsHeadersFor(req);
  function json(body: unknown, status = 200) {
    return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  }
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  const callerClient = createClient(SUPABASE_URL, ANON_KEY, {
    global: { headers: { Authorization: req.headers.get('Authorization') || '' } },
  });
  const { data: userRes, error: userErr } = await callerClient.auth.getUser();
  if (userErr || !userRes?.user) return json({ error: 'Não autenticado.' }, 401);
  const caller = userRes.user;

  const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);

  const since = new Date(Date.now() - 2 * 60_000).toISOString();
  const { data: nudge } = await admin
    .from('friend_nudges')
    .select('id, to_user')
    .eq('from_user', caller.id)
    .is('pushed_at', null)
    .gte('created_at', since)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!nudge) return json({ sent: 0 });

  // Reivindica a cutucada: se duas chamadas chegarem juntas, só uma envia.
  const { data: claimed } = await admin
    .from('friend_nudges')
    .update({ pushed_at: new Date().toISOString() })
    .eq('id', nudge.id)
    .is('pushed_at', null)
    .select('id');
  if (!claimed?.length) return json({ sent: 0 });

  const quiet = new Map<string, Quiet>();
  const levels = new Map<string, NotifyLevel>();
  const lang = (await loadLangs(admin, [nudge.to_user], quiet, levels)).get(nudge.to_user) ?? 'pt';
  if (!levelAllows(levels.get(nudge.to_user), 'notifyFriends')) return json({ sent: 0, muted: true });
  const hourBrt = new Date(Date.now() - 3 * 3600_000).getUTCHours();
  if (isQuietHour(quiet.get(nudge.to_user), hourBrt)) return json({ sent: 0, quiet: true });

  const { data: subs, error: subsErr } = await admin
    .from('push_subscriptions')
    .select('endpoint, p256dh, auth')
    .eq('user_id', nudge.to_user);
  if (subsErr) {
    console.error('friend-nudge-push:', subsErr.message);
    return json({ error: GENERIC_ERROR }, 500);
  }

  const { data: target } = await admin.auth.admin.getUserById(nudge.to_user);
  const sport = sportOf(target?.user?.user_metadata);
  const payload = { ...nudgePush(lang, nudgeName(caller.user_metadata, caller.email), sport), tag: nudgeTag(sport, caller.id) };
  const { sent, stale } = await sendWebPushAll(subs || [], () => payload);
  if (stale.length) await admin.rpc('push_drop_stale', { p_endpoints: stale });
  return json({ sent });
});
