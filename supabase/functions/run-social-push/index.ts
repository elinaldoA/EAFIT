// Push social do EAFIT Run: comentário, curtida e clubes. Os eventos já foram validados e gravados no
// banco (gatilhos de run_comments, run_kudos, run_clubs, run_club_members e runs). O destinatário e o texto NÃO vêm do corpo: a função pega os
// eventos do próprio chamador nos últimos 2 minutos que ainda não foram enviados e marca como enviados
// (um evento, um push). Respeita o nível de avisos e o horário silencioso de quem recebe.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { configureVapid, sendWebPushAll } from '../_shared/webpush.ts';
import { GENERIC_ERROR } from '../_shared/errors.ts';
import { corsHeadersFor } from '../_shared/cors.ts';
import { levelAllows, type NotifyLevel } from '../_shared/notifyLevel.ts';
import { loadLangs } from '../_shared/lang.ts';
import { isQuietHour, type Quiet } from '../_shared/quietHours.ts';
import { nudgeName } from '../_shared/friendNudge.ts';
import { runSocialPush, type RunSocialKind } from '../_shared/runSocial.ts';
import { runClubPush, type RunClubKind } from '../_shared/runClubPush.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY')!;
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

configureVapid();

type Event = { id: number; kind: RunSocialKind; run_id: string; comment_id: number | null; to_user: string };

type ClubEvent = { kind: RunClubKind; club_id: string; club_name: string; goal_km: number | null; to_user: string };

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

  // Reivindica de uma vez: se duas chamadas chegarem juntas, cada evento sai numa só.
  const since = new Date(Date.now() - 2 * 60_000).toISOString();
  const { data: events, error: eventsErr } = await admin
    .from('run_social_events')
    .update({ pushed_at: new Date().toISOString() })
    .eq('from_user', caller.id)
    .is('pushed_at', null)
    .gte('created_at', since)
    .select('id, kind, run_id, comment_id, to_user');
  if (eventsErr) {
    console.error('run_social_events:', eventsErr.message);
    return json({ error: GENERIC_ERROR }, 500);
  }

  const name = nudgeName(caller.user_metadata, caller.email);
  const hourBrt = new Date(Date.now() - 3 * 3600_000).getUTCHours();
  let sent = 0;

  const { data: clubEvents, error: clubErr } = await admin
    .from('run_club_events')
    .update({ pushed_at: new Date().toISOString() })
    .eq('from_user', caller.id)
    .is('pushed_at', null)
    .gte('created_at', since)
    .select('kind, club_id, club_name, goal_km, to_user');
  if (clubErr) console.error('run_club_events:', clubErr.message);

  const quiet = new Map<string, Quiet>();
  const levels = new Map<string, NotifyLevel>();
  const recipients = [...new Set([...(events || []), ...(clubEvents || [])].map((e) => e.to_user as string))];
  const langs = await loadLangs(admin, recipients, quiet, levels);
  const muted = (user: string) => !levelAllows(levels.get(user), 'notifyFriends') || isQuietHour(quiet.get(user), hourBrt);

  async function deliver(user: string, payload: { title: string; body: string; tag: string }) {
    const { data: subs, error: subsErr } = await admin
      .from('push_subscriptions')
      .select('endpoint, p256dh, auth')
      .eq('user_id', user);
    if (subsErr) {
      console.error('push_subscriptions:', subsErr.message);
      return;
    }
    const result = await sendWebPushAll(subs || [], () => payload);
    sent += result.sent;
    if (result.stale.length) await admin.rpc('push_drop_stale', { p_endpoints: result.stale });
  }

  for (const ev of (clubEvents || []) as ClubEvent[]) {
    if (muted(ev.to_user)) continue;
    await deliver(ev.to_user, {
      ...runClubPush(langs.get(ev.to_user) ?? 'pt', ev.kind, name, ev.club_name, ev.goal_km),
      tag: `run-club-${ev.kind}-${ev.club_id}`,
    });
  }

  for (const ev of (events || []) as Event[]) {
    if (muted(ev.to_user)) continue;
    const lang = langs.get(ev.to_user) ?? 'pt';
    const { data: run } = await admin.from('runs').select('title').eq('id', ev.run_id).maybeSingle();
    const { data: comment } = ev.comment_id
      ? await admin.from('run_comments').select('body').eq('id', ev.comment_id).maybeSingle()
      : { data: null };
    await deliver(ev.to_user, {
      ...runSocialPush(lang, ev.kind, name, run?.title, comment?.body),
      tag: `run-social-${ev.kind}-${caller.id}`,
    });
  }
  return json({ sent });
});
