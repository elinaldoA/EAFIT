// Edge Function chamada pelo cron (a cada minuto) pra disparar as
// notificações agendadas em public.scheduled_broadcasts (ver "Agendar" em
// app-admin/src/pages/Broadcast.jsx). Mesmo padrão de send-reminders: sem
// usuário logado, Verify JWT desativado, age via service role e só aceita
// chamada com o header x-cron-secret (ver ../_shared/cronAuth.ts).
// Variáveis ({nome} etc.) são trocadas por pessoa, como em admin-broadcast.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { configureVapid, sendWebPush } from '../_shared/webpush.ts';
import { isAuthorizedCronRequest } from '../_shared/cronAuth.ts';
import { listAllUserIds, saveInbox } from '../_shared/inbox.ts';
import { loadBroadcastVars, personalize, usesVars } from '../_shared/broadcastVars.ts';
import { loadSubscriptions } from '../_shared/subscriptions.ts';
import { hidden } from '../_shared/errors.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const CRON_SECRET = Deno.env.get('CRON_SECRET');

configureVapid();

const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);

Deno.serve(async (req) => {
  if (!isAuthorizedCronRequest(req, CRON_SECRET)) return new Response('Unauthorized', { status: 401 });

  const { data: due, error: dueErr } = await supabase
    .from('scheduled_broadcasts')
    .select('id, title, body, target_user_ids, created_by')
    .is('sent_at', null)
    .lte('scheduled_at', new Date().toISOString());
  if (dueErr) return new Response(JSON.stringify({ error: hidden('send-scheduled-broadcast', dueErr) }), { status: 500 });
  if (!due || due.length === 0) {
    return new Response(JSON.stringify({ processed: 0 }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }

  for (const broadcast of due) {
    // Só a coluna nula é "todos": lista vazia não envia para ninguém.
    const targeted = Array.isArray(broadcast.target_user_ids);
    const { data: subs, error: subsErr } = await loadSubscriptions(supabase, targeted ? broadcast.target_user_ids : null);
    if (subsErr) {
      console.error('scheduled_broadcasts subs error:', subsErr.message);
      continue;
    }

    const vars = usesVars(broadcast.title, broadcast.body)
      ? await loadBroadcastVars(supabase, targeted ? broadcast.target_user_ids : null)
      : null;
    const textFor = (userId: string) => vars
      ? { title: personalize(broadcast.title, vars.get(userId)), body: personalize(broadcast.body, vars.get(userId)) }
      : { title: broadcast.title, body: broadcast.body };

    // Reserva antes de enviar: o cron roda a cada minuto e um disparo demorado
    // seria repetido pela execução seguinte. Quem marca sent_at primeiro envia;
    // um disparo interrompido no meio não é refeito (melhor do que repetir).
    const { data: claimed, error: claimErr } = await supabase.from('scheduled_broadcasts')
      .update({ sent_at: new Date().toISOString(), target_count: subs?.length || 0 })
      .eq('id', broadcast.id).is('sent_at', null).select('id');
    if (claimErr) console.error('scheduled_broadcasts claim error:', claimErr.message);
    if (!claimed?.length) continue;

    // O id vai no push (o app avisa recebimento e clique: push_events) e na caixa do app.
    const campaign = crypto.randomUUID();
    let sent = 0;
    for (const sub of subs || []) {
      const result = await sendWebPush(sub, { ...textFor(sub.user_id as string), campaign });
      if (result === 'sent') sent++;
      else if (result === 'stale') await supabase.rpc('push_drop_stale', { p_endpoints: [sub.endpoint] });
    }

    await supabase.from('scheduled_broadcasts').update({ sent_count: sent }).eq('id', broadcast.id);

    const inboxIds = targeted ? broadcast.target_user_ids : await listAllUserIds(supabase);
    await saveInbox(supabase, inboxIds, (userId) => ({ kind: 'aviso', ...textFor(userId), campaign }));

    await supabase.from('admin_audit_log').insert({
      admin_id: broadcast.created_by,
      target_user_id: null,
      action: 'broadcastPush',
      details: { title: broadcast.title, body: broadcast.body, campaign, targetCount: subs?.length || 0, sent, scheduled: true },
    });
  }

  return new Response(JSON.stringify({ processed: due.length }), { status: 200, headers: { 'Content-Type': 'application/json' } });
});
