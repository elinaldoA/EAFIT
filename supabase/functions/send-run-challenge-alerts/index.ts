// Edge Function chamada de hora em hora pelo pg_cron: avisa quem usa o EAFIT Run
// o EAFIT Walk ou o EAFIT Bike de um desafio novo da comunidade e de quem foi ultrapassado no ranking. Mesmo
// padrão de send-ambassador-alerts: sem usuário logado, Verify JWT desativado,
// age via service role e só aceita x-cron-secret.
//
// Quem avisar e o estado (desafio já anunciado, última posição) vêm de
// run_challenge_alerts_collect(), walk_challenge_alerts_collect() e
// ride_challenge_alerts_collect(), que avança o estado na própria chamada: o aviso
// sai no máximo uma vez. O sino do app guarda o texto mesmo sem push ativo.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { configureVapid, sendWebPush } from '../_shared/webpush.ts';
import { isAuthorizedCronRequest } from '../_shared/cronAuth.ts';
import { levelAllows, type NotifyLevel } from '../_shared/notifyLevel.ts';
import { loadLangs } from '../_shared/lang.ts';
import { nowInSaoPaulo } from '../_shared/engagement.ts';
import { inAlertWindow } from '../_shared/trainerAlerts.ts';
import { buildRunChallengePush, type ChallengeSport, isKnownAlert, runChallengeTag } from '../_shared/runChallengeAlerts.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const CRON_SECRET = Deno.env.get('CRON_SECRET');

configureVapid();

const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);

type AlertRow = { sport: ChallengeSport; user: string; kind: string; challenge: string; title: string; rank: number | null };
type Sub = { user_id: string; endpoint: string; p256dh: string; auth: string };

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (!isAuthorizedCronRequest(req, CRON_SECRET)) return new Response('Unauthorized', { status: 401 });

  // Fora do horário nada é coletado: o estado só avança quando o aviso pode sair.
  const { date, hour } = nowInSaoPaulo();
  if (!inAlertWindow(hour)) return json({ skipped: 'fora do horário de avisos', hour });

  // Um módulo falhar não segura o outro: cada coleta avança o próprio estado.
  const rows: AlertRow[] = [];
  const errors: string[] = [];
  for (const [sport, fn, prefix] of [['run', 'run_challenge_alerts_collect', 'rca'], ['walk', 'walk_challenge_alerts_collect', 'wca'], ['ride', 'ride_challenge_alerts_collect', 'bca']] as const) {
    const { data, error } = await supabase.rpc(fn);
    if (error) {
      console.error(`${fn} error:`, error.message);
      errors.push(error.message);
      continue;
    }
    for (const r of (data || []) as Record<string, unknown>[]) {
      const kind = r[`${prefix}_kind`] as string;
      if (!isKnownAlert(kind)) continue;
      rows.push({
        sport,
        kind,
        user: r[`${prefix}_user`] as string,
        challenge: r[`${prefix}_challenge`] as string,
        title: r[`${prefix}_title`] as string,
        rank: r[`${prefix}_rank`] as number | null,
      });
    }
  }
  if (!rows.length) return errors.length ? json({ error: errors.join('; ') }, 500) : json({ hour, alerts: 0, sent: 0 });

  const userIds = [...new Set(rows.map((r) => r.user))];
  const subsByUser = new Map<string, Sub[]>();
  for (let i = 0; i < userIds.length; i += 500) {
    const { data: subsData, error: subsErr } = await supabase
      .from('push_subscriptions')
      .select('user_id, endpoint, p256dh, auth')
      .in('user_id', userIds.slice(i, i + 500));
    if (subsErr) {
      console.error('push_subscriptions error:', subsErr.message);
      continue;
    }
    for (const s of (subsData || []) as Sub[]) {
      if (!subsByUser.has(s.user_id)) subsByUser.set(s.user_id, []);
      subsByUser.get(s.user_id)!.push(s);
    }
  }
  const levels = new Map<string, NotifyLevel>();
  const langs = await loadLangs(supabase, userIds, undefined, levels);
  const pushFor = (r: AlertRow) =>
    buildRunChallengePush({ kind: r.kind, title: r.title, rank: r.rank }, langs.get(r.user) ?? 'pt', r.sport);

  // Sino do app: sempre, com ou sem push.
  const bell = rows.map((r) => ({ user_id: r.user, kind: `${r.sport}_challenge`, ...pushFor(r) }));
  for (let i = 0; i < bell.length; i += 500) {
    const { error: bellErr } = await supabase.from('user_notifications').insert(bell.slice(i, i + 500));
    if (bellErr) console.error('user_notifications error:', bellErr.message);
  }

  let sent = 0;
  for (const r of rows) {
    const subs = levelAllows(levels.get(r.user), 'notifyFriends') ? (subsByUser.get(r.user) || []) : [];
    if (!subs.length) continue;
    const push = pushFor(r);
    let delivered = false;
    for (const sub of subs) {
      const result = await sendWebPush(sub, { ...push, tag: runChallengeTag(r.kind, r.challenge, date, r.sport) });
      if (result === 'sent') delivered = true;
      else if (result === 'stale') await supabase.rpc('push_drop_stale', { p_endpoints: [sub.endpoint] });
    }
    if (delivered) sent++;
  }

  return json({ hour, alerts: rows.length, sent });
});
