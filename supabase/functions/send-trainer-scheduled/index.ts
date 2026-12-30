// Edge Function chamada de 5 em 5 minutos pelo pg_cron: entrega os recados que
// o personal agendou. Mesmo padrão de send-trainer-alerts: sem usuário logado,
// Verify JWT desativado, age via service role e só aceita x-cron-secret.
//
// Quem recebe é decidido no banco por trainer_dispatch_scheduled(), que já
// grava os recados em trainer_messages e marca o agendamento como enviado;
// aqui só sai o push para esses alunos. Se o push falhar, o recado já está no
// app do aluno, como num envio normal.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { configureVapid, sendWebPush } from '../_shared/webpush.ts';
import { isAuthorizedCronRequest } from '../_shared/cronAuth.ts';
import { levelAllows, type NotifyLevel } from '../_shared/notifyLevel.ts';
import { loadLangs } from '../_shared/lang.ts';
import { defaultMessageTitle, previewText } from '../_shared/trainerPush.ts';
import { loadSubscriptions } from '../_shared/subscriptions.ts';
import { GENERIC_ERROR } from '../_shared/errors.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const CRON_SECRET = Deno.env.get('CRON_SECRET');

configureVapid();

const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);

type Dispatched = { sd_id: string; sd_trainer: string; sd_body: string; sd_clients: string[] };
type Sub = { user_id: string; endpoint: string; p256dh: string; auth: string };

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (!isAuthorizedCronRequest(req, CRON_SECRET)) return new Response('Unauthorized', { status: 401 });

  const { data, error } = await supabase.rpc('trainer_dispatch_scheduled');
  if (error) {
    console.error('trainer_dispatch_scheduled error:', error.message);
    return json({ error: GENERIC_ERROR }, 500);
  }

  const rows = (data || []) as Dispatched[];
  if (!rows.length) return json({ dispatched: 0, pushed: 0 });

  const clientIds = [...new Set(rows.flatMap((r) => r.sd_clients))];
  // Estes recados saem por aqui: marcados para o trainer-push não repetir.
  for (const r of rows) {
    const { error: markErr } = await supabase.from('trainer_messages').update({ pushed_at: new Date().toISOString() })
      .eq('trainer_id', r.sd_trainer).eq('sender', 'trainer').eq('body', r.sd_body).in('client_id', r.sd_clients).is('pushed_at', null);
    if (markErr) console.error('trainer_messages pushed_at:', markErr.message);
  }
  const { data: subsData, error: subsErr } = await loadSubscriptions(supabase, clientIds);
  if (subsErr) console.error('push_subscriptions error:', subsErr.message);

  const subsByUser = new Map<string, Sub[]>();
  for (const s of (subsData || []) as Sub[]) {
    if (!subsByUser.has(s.user_id)) subsByUser.set(s.user_id, []);
    subsByUser.get(s.user_id)!.push(s);
  }
  const levels = new Map<string, NotifyLevel>();
  const langs = await loadLangs(supabase, clientIds, undefined, levels);

  let pushed = 0;
  for (const r of rows) {
    for (const clientId of r.sd_clients) {
      if (!levelAllows(levels.get(clientId), 'notifyClasses')) continue;
      const title = defaultMessageTitle(langs.get(clientId) ?? 'pt');
      for (const sub of subsByUser.get(clientId) || []) {
        const result = await sendWebPush(sub, { title, body: previewText(r.sd_body), tag: 'trainer-message' });
        if (result === 'sent') pushed++;
        else if (result === 'stale') await supabase.rpc('push_drop_stale', { p_endpoints: [sub.endpoint] });
      }
    }
  }

  return json({ dispatched: rows.length, pushed });
});
