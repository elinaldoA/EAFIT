// Edge Function chamada de hora em hora pelo pg_cron: dispara as notificações
// automáticas de engajamento (public.engagement_rules). Mesmo padrão de
// send-reminders/send-scheduled-broadcast: sem usuário logado, Verify JWT
// desativado, age via service role e só aceita o header x-cron-secret.
//
// Quem recebe cada tipo (e todas as travas: opt-out, push ativo, intervalo
// mínimo, 1 por dia) é decidido no banco por engagement_candidates() — aqui só
// se escolhe as regras do horário atual, aplica o limite semanal por pessoa
// (app_settings 'push_cap'), renderiza o texto e envia.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { configureVapid, sendWebPush } from '../_shared/webpush.ts';
import { isAuthorizedCronRequest } from '../_shared/cronAuth.ts';
import { saveInbox } from '../_shared/inbox.ts';
import {
  applyWeeklyCap, isRuleDue, nowInSaoPaulo, pickRuleText, renderTemplate, weeklyCap, type EngagementRule,
} from '../_shared/engagement.ts';
import { levelAllows, type NotifyLevel } from '../_shared/notifyLevel.ts';
import { loadLangs, trVars } from '../_shared/lang.ts';
import { isQuietHour, type Quiet } from '../_shared/quietHours.ts';

const WORKOUT_KINDS = [
  'plan_expiring', 'first_workout', 'first_workout_late', 'no_plan', 'second_workout',
  'weekly_goal', 'workout_today', 'comeback', 'activation', 'welcome',
]; // mantenha em sincronia com WORKOUT_KINDS de app-react/src/lib/pushTarget.js

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const CRON_SECRET = Deno.env.get('CRON_SECRET');

configureVapid();

const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);

type Candidate = { user_id: string; nome: string; vars: Record<string, string | number> };
type Sub = { user_id: string; endpoint: string; p256dh: string; auth: string };

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (!isAuthorizedCronRequest(req, CRON_SECRET)) return new Response('Unauthorized', { status: 401 });

  const { date, hour, dow } = nowInSaoPaulo();

  const { data: rules, error: rulesErr } = await supabase
    .from('engagement_rules')
    .select('kind, send_hour, weekdays, per_user_hour, title, body, title_en, body_en')
    .eq('enabled', true)
    .order('priority', { ascending: true });
  if (rulesErr) return json({ error: rulesErr.message }, 500);

  const { data: capRow } = await supabase.from('app_settings').select('value').eq('key', 'push_cap').maybeSingle();
  const cap = weeklyCap(capRow?.value);

  // Avisos recebidos nos últimos 7 dias por pessoa (atualizado a cada envio).
  const sentLast7 = new Map<string, number>();
  async function loadSentLast7(ids: string[]) {
    const missing = ids.filter((id) => !sentLast7.has(id));
    for (let i = 0; i < missing.length; i += 500) {
      const chunk = missing.slice(i, i + 500);
      const { data, error } = await supabase
        .from('user_notifications')
        .select('user_id')
        .in('user_id', chunk)
        .gte('created_at', new Date(Date.now() - 7 * 86400000).toISOString());
      if (error) {
        console.error('user_notifications (limite) error:', error.message);
        continue;
      }
      for (const id of chunk) sentLast7.set(id, 0);
      for (const r of data || []) sentLast7.set(r.user_id as string, (sentLast7.get(r.user_id as string) ?? 0) + 1);
    }
  }

  const summary: { kind: string; candidates: number; sent: number; capped?: number }[] = [];

  // Em sequência (não em paralelo): cada regra grava o log antes da próxima
  // consultar candidatos, é isso que garante no máximo 1 push por usuário/dia.
  for (const rule of (rules || []) as EngagementRule[]) {
    if (!isRuleDue(rule, hour, dow)) continue;

    const { data: candidates, error: candErr } = await supabase.rpc('engagement_candidates', { rule_kind: rule.kind });
    if (candErr) {
      console.error(`engagement_candidates(${rule.kind}) error:`, candErr.message);
      summary.push({ kind: rule.kind, candidates: 0, sent: 0 });
      continue;
    }
    const all = (candidates || []) as Candidate[];
    if (cap) await loadSentLast7(all.map((c) => c.user_id));
    const { allowed: list, capped } = applyWeeklyCap(all, sentLast7, cap);
    if (!list.length) {
      summary.push({ kind: rule.kind, candidates: all.length, sent: 0, capped });
      continue;
    }

    const { data: subs, error: subsErr } = await supabase
      .from('push_subscriptions')
      .select('user_id, endpoint, p256dh, auth')
      .in('user_id', list.map((c) => c.user_id));
    if (subsErr) {
      console.error('push_subscriptions error:', subsErr.message);
      continue;
    }
    const subsByUser = new Map<string, Sub[]>();
    for (const s of (subs || []) as Sub[]) {
      if (!subsByUser.has(s.user_id)) subsByUser.set(s.user_id, []);
      subsByUser.get(s.user_id)!.push(s);
    }

    const quietByUser = new Map<string, Quiet>();
    const levels = new Map<string, NotifyLevel>();
    const langs = await loadLangs(supabase, list.map((c) => c.user_id), quietByUser, levels);

    let sentUsers = 0;
    for (const c of list) {
      // Horário silencioso da pessoa (Perfil → Notificações): o incentivo não sai agora.
      if (isQuietHour(quietByUser.get(c.user_id), hour)) continue;
      // Central de notificações: no nível básico só os incentivos de treino saem.
      if (!levelAllows(levels.get(c.user_id), WORKOUT_KINDS.includes(rule.kind) ? 'notifyEngagement' : 'notifyEngagementExtra')) continue;
      const lang = langs.get(c.user_id) ?? 'pt';
      const text = pickRuleText(rule, lang);
      // sem versão em inglês da regra, o texto sai em português (vars também)
      const values = { nome: c.nome, ...(text.title === rule.title ? c.vars : trVars(lang, c.vars)) };
      const title = renderTemplate(text.title, values);
      const body = renderTemplate(text.body, values);

      let delivered = false;
      for (const sub of subsByUser.get(c.user_id) || []) {
        const result = await sendWebPush(sub, { title, body, tag: `engagement-${rule.kind}-${date}` });
        if (result === 'sent') delivered = true;
        else if (result === 'stale') await supabase.rpc('push_drop_stale', { p_endpoints: [sub.endpoint] });
      }

      if (delivered) {
        sentUsers++;
        const { error: logErr } = await supabase
          .from('notification_log')
          .insert({ user_id: c.user_id, kind: rule.kind, title, body });
        if (logErr) console.error('notification_log insert error:', logErr.message);
        await saveInbox(supabase, [c.user_id], { kind: rule.kind, title, body });
        if (cap) sentLast7.set(c.user_id, (sentLast7.get(c.user_id) ?? 0) + 1);
      }
    }
    summary.push({ kind: rule.kind, candidates: all.length, sent: sentUsers, capped });
  }

  return json({ hour, dow, rules: summary });
});
