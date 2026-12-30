// Push para o personal quando o aluno responde a um recado. A resposta já foi
// gravada pelo RPC client_send_reply (feito pelo app antes desta chamada). O
// texto e o destinatário NÃO vêm do corpo da requisição: a função pega a última
// resposta que o próprio chamador gravou (nos últimos 2 minutos) e ainda não foi
// enviada, marca como enviada (uma resposta, um push) e manda ao personal do
// vínculo ativo dele. Assim ninguém consegue disparar push com
// texto arbitrário nem para quem não é o seu personal.
//
// Com `appointment_id` no corpo, avisa o personal da resposta do aluno a uma
// aula (confirmou/recusou): a função confere no banco que a aula é do chamador,
// que ele respondeu há pouco e que o vínculo está ativo; texto e destino saem
// do banco, nunca do corpo.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { configureVapid, sendWebPushAll } from '../_shared/webpush.ts';
import { GENERIC_ERROR } from '../_shared/errors.ts';
import { corsHeadersFor } from '../_shared/cors.ts';
import { previewText, replyTitle } from '../_shared/trainerPush.ts';
import { loadLangs } from '../_shared/lang.ts';
import { buildResponsePush } from '../_shared/appointmentReminders.ts';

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

  const meta = (caller.user_metadata || {}) as Record<string, unknown>;
  const name = String(meta.nome || meta.apelido || (caller.email || '').split('@')[0] || 'Seu aluno').slice(0, 40);

  async function pushToTrainer(trainerId: string, payload: { title: string; body: string; tag: string }) {
    const { data: subs, error: subsErr } = await admin
      .from('push_subscriptions')
      .select('endpoint, p256dh, auth')
      .eq('user_id', trainerId);
    if (subsErr) {
      console.error('reply-push:', subsErr.message);
      return json({ error: GENERIC_ERROR }, 500);
    }
    const { sent, stale } = await sendWebPushAll(subs || [], () => payload);
    if (stale.length) await admin.rpc('push_drop_stale', { p_endpoints: stale });
    return json({ sent });
  }

  let payload: { appointment_id?: unknown } = {};
  try { payload = await req.json(); } catch { /* corpo vazio: fluxo de resposta a recado */ }

  if (typeof payload.appointment_id === 'string') {
    const { data: appt } = await admin
      .from('trainer_appointments')
      .select('trainer_id, starts_at, status, responded_at')
      .eq('id', payload.appointment_id)
      .eq('client_id', caller.id)
      .maybeSingle();
    if (!appt || !['confirmed', 'declined'].includes(appt.status)) return json({ sent: 0 });
    if (!appt.responded_at || Date.now() - new Date(appt.responded_at).getTime() > 2 * 60_000) return json({ sent: 0 });

    const { data: apptLink } = await admin
      .from('trainer_clients')
      .select('trainer_id')
      .eq('client_id', caller.id)
      .eq('trainer_id', appt.trainer_id)
      .eq('status', 'active')
      .maybeSingle();
    if (!apptLink) return json({ sent: 0 });

    // Um aviso por resposta: repetir a mesma não envia de novo, e trocar de
    // ideia em sequência sai no máximo um por minuto.
    const now = Date.now();
    const { data: claimed, error: claimErr } = await admin
      .from('trainer_appointments')
      .update({ response_pushed_status: appt.status, response_pushed_at: new Date(now).toISOString() })
      .eq('id', payload.appointment_id)
      .eq('client_id', caller.id)
      .or(`response_pushed_status.is.null,response_pushed_status.neq.${appt.status}`)
      .or(`response_pushed_at.is.null,response_pushed_at.lt."${new Date(now - 60_000).toISOString()}"`)
      .select('id');
    if (claimErr) console.error('reply-push claim:', claimErr.message);
    if (!claimed?.length) return json({ sent: 0 });

    const trainerLang = (await loadLangs(admin, [appt.trainer_id])).get(appt.trainer_id) ?? 'pt';
    const push = buildResponsePush(appt.status as 'confirmed' | 'declined', name, appt.starts_at, trainerLang);
    return await pushToTrainer(appt.trainer_id, { ...push, tag: `appt-response-${payload.appointment_id}` });
  }

  const since = new Date(Date.now() - 2 * 60_000).toISOString();
  const { data: replies, error: replyErr } = await admin
    .from('trainer_messages')
    .update({ pushed_at: new Date().toISOString() })
    .eq('client_id', caller.id)
    .eq('sender', 'client')
    .is('pushed_at', null)
    .gte('created_at', since)
    .select('trainer_id, body, created_at');
  if (replyErr) console.error('reply-push claim:', replyErr.message);
  const reply = (replies || []).sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))[0];
  if (!reply) return json({ sent: 0 });

  const { data: link } = await admin
    .from('trainer_clients')
    .select('trainer_id')
    .eq('client_id', caller.id)
    .eq('trainer_id', reply.trainer_id)
    .eq('status', 'active')
    .maybeSingle();
  if (!link) return json({ sent: 0 });

  const replyLang = (await loadLangs(admin, [link.trainer_id])).get(link.trainer_id) ?? 'pt';
  return await pushToTrainer(link.trainer_id, {
    title: replyTitle(name, replyLang),
    body: previewText(String(reply.body)),
    tag: `trainer-reply-${caller.id}`,
  });
});
