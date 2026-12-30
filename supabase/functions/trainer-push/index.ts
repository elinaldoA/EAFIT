// Push do personal para os alunos: recado, aula marcada ou cancelada e cobrança.
// Tudo isso já foi gravado pelas RPCs do personal antes desta chamada. O corpo
// só diz para quais alunos olhar: título e texto NUNCA vêm dele (quem chama não
// consegue pôr texto livre no aparelho de ninguém). Cada registro é enviado uma
// vez (pushed_at marcado de forma atômica; ver
// supabase/migrations/20270521010000_trainer_push_once.sql). Mesmo padrão de
// auth de admin-broadcast: o JWT identifica quem chama, e os destinatários são
// cruzados com trainer_clients (vínculo ativo do chamador).
import { createClient } from 'npm:@supabase/supabase-js@2';
import { configureVapid, sendWebPushAll } from '../_shared/webpush.ts';
import { corsHeadersFor } from '../_shared/cors.ts';
import {
  type AppointmentRow, bookedPush, canceledPush, type ChargeRow, chargePush, type MessageRow, messagePush, pickRecipients, type Push,
} from '../_shared/trainerPush.ts';
import { levelAllows, type NotifyLevel } from '../_shared/notifyLevel.ts';
import { loadLangs } from '../_shared/lang.ts';
import { fetchAll } from '../_shared/paginate.ts';
import { loadSubscriptions } from '../_shared/subscriptions.ts';
import { GENERIC_ERROR } from '../_shared/errors.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY')!;
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

// Só o que foi gravado agora há pouco: a chamada vem logo depois da RPC.
const WINDOW_MS = 5 * 60_000;

configureVapid();

const groupByClient = <T extends { client_id: string }>(rows: T[]) => {
  const map = new Map<string, T[]>();
  for (const row of rows) map.set(row.client_id, [...(map.get(row.client_id) || []), row]);
  return map;
};

Deno.serve(async (req) => {
  const corsHeaders = corsHeadersFor(req);
  function json(body: unknown, status = 200) {
    return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  }
  function fail(err: { message: string }) {
    console.error('trainer-push:', err.message);
    return json({ error: GENERIC_ERROR }, 500);
  }
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  const callerClient = createClient(SUPABASE_URL, ANON_KEY, {
    global: { headers: { Authorization: req.headers.get('Authorization') || '' } },
  });
  const { data: userRes, error: userErr } = await callerClient.auth.getUser();
  if (userErr || !userRes?.user) return json({ error: 'Não autenticado.' }, 401);
  const callerId = userRes.user.id;

  const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);

  const { data: trainer } = await admin.from('trainers').select('user_id').eq('user_id', callerId).maybeSingle();
  if (!trainer) return json({ error: 'Acesso negado.' }, 403);

  let payload: { client_ids?: unknown };
  try {
    payload = await req.json();
  } catch {
    return json({ error: 'Corpo inválido.' }, 400);
  }

  const { data: links, error: linksErr } = await fetchAll((from, to) => admin
    .from('trainer_clients')
    .select('client_id')
    .eq('trainer_id', callerId)
    .eq('status', 'active')
    .order('client_id').range(from, to));
  if (linksErr) return fail(linksErr);

  const recipients = pickRecipients(payload?.client_ids, (links || []).map((l) => l.client_id as string));
  if (recipients.length === 0) return json({ sent: 0 });

  const now = new Date().toISOString();
  const since = new Date(Date.now() - WINDOW_MS).toISOString();
  // Cada update reivindica e devolve numa operação só: duas chamadas juntas não repetem o envio.
  const [messages, booked, canceled, charges] = await Promise.all([
    admin.from('trainer_messages').update({ pushed_at: now })
      .eq('trainer_id', callerId).eq('sender', 'trainer').in('client_id', recipients)
      .is('pushed_at', null).gte('created_at', since)
      .select('client_id, body, kind, created_at'),
    admin.from('trainer_appointments').update({ pushed_at: now })
      .eq('trainer_id', callerId).eq('status', 'pending').in('client_id', recipients)
      .is('pushed_at', null).gte('created_at', since)
      .select('client_id, starts_at, place'),
    admin.from('trainer_appointments').update({ cancel_pushed_at: now })
      .eq('trainer_id', callerId).eq('status', 'cancelled').in('client_id', recipients)
      .is('cancel_pushed_at', null).gte('responded_at', since)
      .select('client_id, starts_at'),
    admin.from('trainer_charges').update({ pushed_at: now })
      .eq('trainer_id', callerId).eq('status', 'open').in('client_id', recipients)
      .is('pushed_at', null).gte('created_at', since)
      .select('client_id, description, amount_cents, due_date'),
  ]);
  const failed = messages.error || booked.error || canceled.error || charges.error;
  if (failed) return fail(failed);

  const byMessage = groupByClient((messages.data || []) as MessageRow[]);
  const byBooked = groupByClient((booked.data || []) as AppointmentRow[]);
  const byCanceled = groupByClient((canceled.data || []) as AppointmentRow[]);
  const byCharge = groupByClient((charges.data || []) as ChargeRow[]);
  const targets = [...new Set([...byMessage.keys(), ...byBooked.keys(), ...byCanceled.keys(), ...byCharge.keys()])];
  if (targets.length === 0) return json({ sent: 0, recipients: 0 });

  const { data: subs, error: subsErr } = await loadSubscriptions(admin, targets);
  if (subsErr) return fail(subsErr);

  const levels = new Map<string, NotifyLevel>();
  const langs = await loadLangs(admin, targets, undefined, levels);

  let sent = 0;
  for (const clientId of targets) {
    if (!levelAllows(levels.get(clientId), 'notifyClasses')) continue; // nível "nenhuma" da central de notificações
    const lang = langs.get(clientId) ?? 'pt';
    const pushes: Push[] = [];
    const lastMessage = byMessage.get(clientId)?.sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
    if (lastMessage) pushes.push(messagePush(lastMessage, lang));
    const appointments = byBooked.get(clientId);
    if (appointments) pushes.push(bookedPush(appointments, lang));
    for (const appointment of byCanceled.get(clientId) || []) pushes.push(canceledPush(appointment, lang));
    const due = byCharge.get(clientId);
    if (due) pushes.push(chargePush(due, lang));

    const clientSubs = (subs || []).filter((s) => s.user_id === clientId);
    for (const push of pushes) {
      const result = await sendWebPushAll(clientSubs, () => push);
      sent += result.sent;
      if (result.stale.length) await admin.rpc('push_drop_stale', { p_endpoints: result.stale });
    }
  }

  return json({ sent, recipients: targets.length });
});
