// Relatório semanal e alertas da equipe (painel: Sistema → Relatórios e
// alertas). Chamada pelo cron de hora em hora (header x-cron-secret, Verify JWT
// desativado, como send-engagement):
//   - confere os alertas (ops_alert_check) e manda e-mail e push aos admins
//     quando um passa do limite, respeitando o intervalo de repetição;
//   - às segundas às 8h (Brasília) manda o relatório da semana;
//   - avisa pedidos de personal novos (agregado, 1 por hora) e o resultado a quem pediu.
// Também aceita um admin logado com { mode: 'digest_me' }: manda o relatório
// agora só para quem pediu (botão "Enviar para mim" no painel).
import { createClient } from 'npm:@supabase/supabase-js@2';
import { isAuthorizedCronRequest } from '../_shared/cronAuth.ts';
import { corsHeadersFor } from '../_shared/cors.ts';
import { sendEmail, sendEmailBatch } from '../_shared/email.ts';
import { renderEmail } from '../_shared/emailLayout.ts';
import { nowInSaoPaulo } from '../_shared/engagement.ts';
import { configureVapid, sendWebPush } from '../_shared/webpush.ts';
import { loadLangs } from '../_shared/lang.ts';
import type { Quiet } from '../_shared/quietHours.ts';
import type { NotifyLevel } from '../_shared/notifyLevel.ts';
import {
  type TrainerRequestCandidate, adminRequestsEmail, adminRequestsPush, splitCandidates, userDecidedPush, userPushDecision,
} from '../_shared/trainerRequestAlerts.ts';
import {
  ALERT_LABELS, type AlertRow, type DigestMetrics, alertEmail, digestEmail, dueAlerts, isDigestTime,
} from '../_shared/adminDigest.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY')!;
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const CRON_SECRET = Deno.env.get('CRON_SECRET');

configureVapid();

const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);

async function recipients(kind: 'digest' | 'alerts'): Promise<{ user_id: string; email: string }[]> {
  const { data, error } = await admin.rpc('ops_admin_recipients', { p_kind: kind });
  if (error) {
    console.error('ops_admin_recipients error:', error.message);
    return [];
  }
  return data || [];
}

async function loadMetrics(): Promise<DigestMetrics | null> {
  const { data, error } = await admin.rpc('ops_digest_metrics');
  if (error) {
    console.error('ops_digest_metrics error:', error.message);
    return null;
  }
  return data as DigestMetrics;
}

async function runAlerts() {
  const { data, error } = await admin.rpc('ops_alert_check');
  if (error) {
    console.error('ops_alert_check error:', error.message);
    return { fired: [] as string[] };
  }
  const due = dueAlerts((data || []) as AlertRow[]);
  if (!due.length) return { fired: [] as string[] };

  const to = await recipients('alerts');
  const email = renderEmail('pt', alertEmail(due));
  const sent = await sendEmailBatch(to.map((r) => ({ to: r.email, email, options: { kind: 'alerta' } })));

  // Push nos aparelhos dos admins que querem alertas.
  if (to.length) {
    const { data: subs } = await admin.from('push_subscriptions').select('endpoint, p256dh, auth')
      .in('user_id', to.map((r) => r.user_id));
    const title = `⚠️ ${due.map((a) => ALERT_LABELS[a.ac_key] || a.ac_key).join(', ')}`;
    for (const sub of subs || []) {
      const result = await sendWebPush(sub, { title, body: due.map((a) => a.ac_detail).join(' · '), tag: 'admin-alert' });
      if (result === 'stale') await admin.rpc('push_drop_stale', { p_endpoints: [sub.endpoint] });
    }
  }

  const now = new Date().toISOString();
  await admin.from('admin_alert_rules').update({ last_fired_at: now }).in('key', due.map((a) => a.ac_key));
  await admin.from('admin_alert_log').insert(due.map((a) => ({
    key: a.ac_key, value: a.ac_value, threshold: a.ac_threshold, detail: a.ac_detail, notified: sent,
  })));
  return { fired: due.map((a) => a.ac_key) };
}

async function runDigest(only?: { email: string }) {
  const m = await loadMetrics();
  if (!m) return { sent: 0 };
  const email = renderEmail('pt', digestEmail(m));
  if (only) return { sent: (await sendEmail(only.email, email, { kind: 'relatorio' })) === 'sent' ? 1 : 0 };
  const to = await recipients('digest');
  const sent = await sendEmailBatch(to.map((r) => ({ to: r.email, email, options: { kind: 'relatorio' } })));
  await admin.from('admin_alert_log').insert({ key: 'relatorio', detail: 'relatório semanal', notified: sent });
  return { sent };
}

// Pedidos de personal: um aviso agregado por hora aos admins com a área 'users' (só contagem
// e link) e um push genérico a quem teve o pedido decidido. O limite de 1 por hora vale no
// banco (trainer_request_alert_candidates não devolve nada se já houve aviso há menos de 55 min)
// e o cron deste job roda uma vez por hora. A marcação (admin_notified_at / user_notified_at)
// só acontece depois do envio. Sem dado pessoal nos logs.
async function runTrainerRequests(hour: number) {
  const { data, error } = await admin.rpc('trainer_request_alert_candidates');
  if (error) {
    console.error('trainer_request_alert_candidates error:', error.message);
    return { admin: 0, users: 0 };
  }
  const { adminIds, userRows } = splitCandidates(data as TrainerRequestCandidate[]);
  let adminSent = 0;
  let usersSent = 0;

  if (adminIds.length) {
    const { data: rcpt, error: rcptErr } = await admin.rpc('trainer_request_admin_recipients');
    if (rcptErr) console.error('trainer_request_admin_recipients error:', rcptErr.message);
    const to = (rcpt || []) as { user_id: string; email: string }[];
    if (to.length) {
      const email = renderEmail('pt', adminRequestsEmail(adminIds.length));
      const emails = await sendEmailBatch(to.map((r) => ({ to: r.email, email, options: { kind: 'alerta' } })));
      const { data: subs } = await admin.from('push_subscriptions').select('endpoint, p256dh, auth')
        .in('user_id', to.map((r) => r.user_id));
      let pushed = 0;
      for (const sub of subs || []) {
        const result = await sendWebPush(sub, adminRequestsPush(adminIds.length));
        if (result === 'sent') pushed++;
        else if (result === 'stale') await admin.rpc('push_drop_stale', { p_endpoints: [sub.endpoint] });
      }
      if (emails > 0 || pushed > 0) {
        const { error: markErr } = await admin.rpc('trainer_request_mark_admin_notified', { p_ids: adminIds });
        if (markErr) console.error('trainer_request_mark_admin_notified error:', markErr.message);
        adminSent = adminIds.length;
      }
    }
  }

  if (userRows.length) {
    const userIds = [...new Set(userRows.map((r) => r.userId))];
    const quiet = new Map<string, Quiet>();
    const levels = new Map<string, NotifyLevel>();
    const langs = await loadLangs(admin, userIds, quiet, levels);
    const { data: subsData } = await admin.from('push_subscriptions').select('user_id, endpoint, p256dh, auth')
      .in('user_id', userIds);
    const subsByUser = new Map<string, { endpoint: string; p256dh: string; auth: string }[]>();
    for (const s of subsData || []) {
      if (!subsByUser.has(s.user_id)) subsByUser.set(s.user_id, []);
      subsByUser.get(s.user_id)!.push(s);
    }
    const done: string[] = [];
    for (const r of userRows) {
      const decision = userPushDecision(levels.get(r.userId), quiet.get(r.userId), hour);
      if (decision === 'quiet') continue; // tenta de novo na próxima hora (janela de 3 dias)
      if (decision === 'skip') { done.push(r.id); continue; } // fica só no sino do app
      let delivered = false;
      for (const sub of subsByUser.get(r.userId) || []) {
        const result = await sendWebPush(sub, userDecidedPush(langs.get(r.userId) ?? 'pt', r.id));
        if (result === 'sent') delivered = true;
        else if (result === 'stale') await admin.rpc('push_drop_stale', { p_endpoints: [sub.endpoint] });
      }
      if (delivered) usersSent++;
      // Sem aparelho inscrito não há o que reenviar: o sino já tem o resultado.
      done.push(r.id);
    }
    if (done.length) {
      const { error: markErr } = await admin.rpc('trainer_request_mark_user_notified', { p_ids: done });
      if (markErr) console.error('trainer_request_mark_user_notified error:', markErr.message);
    }
  }
  return { admin: adminSent, users: usersSent };
}

Deno.serve(async (req) => {
  const corsHeaders = corsHeadersFor(req);
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  // Admin logado pedindo o relatório para si.
  if (!isAuthorizedCronRequest(req, CRON_SECRET)) {
    const caller = createClient(SUPABASE_URL, ANON_KEY, { global: { headers: { Authorization: req.headers.get('Authorization') || '' } } });
    const { data: userRes } = await caller.auth.getUser();
    const user = userRes?.user;
    if (!user?.email) return json({ error: 'Não autenticado.' }, 401);
    // is_admin() exige sessão com 2ª etapa (aal2): senha sozinha não basta.
    const { data: isAdmin } = await caller.rpc('is_admin');
    if (isAdmin !== true) return json({ error: 'Acesso negado.' }, 403);
    let body: { mode?: string } = {};
    try { body = await req.json(); } catch { /* corpo vazio */ }
    if (body.mode !== 'digest_me') return json({ error: 'Modo inválido.' }, 400);
    return json(await runDigest({ email: user.email }));
  }

  const { hour, dow } = nowInSaoPaulo();
  const alerts = await runAlerts();
  const digest = isDigestTime(hour, dow) ? await runDigest() : null;
  const trainerRequests = await runTrainerRequests(hour);
  return json({ hour, dow, alerts, digest, trainerRequests });
});
