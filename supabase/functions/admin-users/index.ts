// API do backoffice pra ações que só a GoTrue Admin API resolve (banir,
// desativar, resetar senha, excluir conta de terceiros, editar metadata de terceiros) —
// nada disso é alcançável via PostgREST/RLS. Mesmo padrão de
// delete-account/index.ts: cliente anon com o JWT de quem chamou pra
// identificar o admin, cliente service role pra agir. Diferente dele, aqui
// SEMPRE se confirma antes que quem chamou é admin (rpc is_admin, que exige 2ª etapa).
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { corsHeadersFor } from '../_shared/cors.ts';
import { refuseUserAction } from '../_shared/adminGuard.ts';
import { deleteUserData } from '../_shared/deleteUserData.ts';
import { countWorkouts, logAccountDeletion } from '../_shared/accountDeletion.ts';
import { sendEmail } from '../_shared/email.ts';
import { APP_URL, renderEmail } from '../_shared/emailLayout.ts';
import { emailChangedEmail, firstNameOf } from '../_shared/emailTexts.ts';
import { langOf } from '../_shared/lang.ts';
import { errorText, GENERIC_ERROR } from '../_shared/errors.ts';
import { BAN_FOREVER, deactivateAccount, normalizeReason, reactivateAccount } from '../_shared/accountDeactivation.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY')!;
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

async function logAudit(admin: SupabaseClient, adminId: string, targetUserId: string | null, action: string, details: unknown) {
  await admin.from('admin_audit_log').insert({ admin_id: adminId, target_user_id: targetUserId, action, details });
}

Deno.serve(async (req) => {
  const corsHeaders = corsHeadersFor(req);
  function json(body: unknown, status = 200) {
    return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  }
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  const authHeader = req.headers.get('Authorization') || '';
  const callerClient = createClient(SUPABASE_URL, ANON_KEY, {
    global: { headers: { Authorization: authHeader } },
  });

  const { data: userRes, error: userErr } = await callerClient.auth.getUser();
  if (userErr || !userRes?.user) {
    return json({ error: 'Não autenticado.' }, 401);
  }
  const callerId = userRes.user.id;

  // is_admin() exige sessão com 2ª etapa (aal2): senha sozinha não basta.
  const { data: isAdmin, error: adminErr } = await callerClient.rpc('is_admin');
  if (adminErr || isAdmin !== true) {
    return json({ error: 'Acesso negado.' }, 403);
  }

  const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json({ error: 'Corpo inválido.' }, 400);
  }

  const { action, targetUserId } = body as { action?: string; targetUserId?: string };
  if (!action || !targetUserId) {
    return json({ error: 'Faltam "action" e "targetUserId".' }, 400);
  }

  try {
    // Papel e alvo: ver _shared/adminGuard.ts. Falha ao conferir = recusa.
    const [canUsers, canAdmins, recent, targetProfile] = await Promise.all([
      callerClient.rpc('admin_can', { area: 'users' }),
      callerClient.rpc('admin_can', { area: 'admins' }),
      callerClient.rpc('recent_mfa'),
      admin.from('profiles').select('is_admin, email').eq('id', targetUserId).maybeSingle(),
    ]);
    const failed = canUsers.error || canAdmins.error || recent.error || targetProfile.error;
    if (failed) throw failed;
    const typedEmail = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    // O e-mail que vale é o do login: o do perfil pode estar desatualizado.
    let currentEmail = String(targetProfile.data?.email || '').toLowerCase();
    if (action === 'updateProfile' && typedEmail) {
      const { data: target, error: getErr } = await admin.auth.admin.getUserById(targetUserId);
      if (getErr || !target?.user) throw getErr || new Error('Usuário não encontrado.');
      currentEmail = (target.user.email || '').toLowerCase();
    }
    const refusal = refuseUserAction({
      action, callerId, targetId: targetUserId,
      targetIsAdmin: targetProfile.data?.is_admin === true,
      canUsers: canUsers.data === true, canAdmins: canAdmins.data === true, recentMfa: recent.data === true,
      changesEmail: !!typedEmail && typedEmail !== currentEmail,
    });
    if (refusal) return json({ error: refusal.error }, refusal.status);

    switch (action) {
      case 'ban': {
        const { error } = await admin.auth.admin.updateUserById(targetUserId, { ban_duration: BAN_FOREVER });
        if (error) throw error;
        await logAudit(admin, callerId, targetUserId, 'ban', null);
        return json({ ok: true });
      }

      // Também apaga o registro de desativação, se houver: login liberado com
      // a conta ainda marcada como desativada derrubaria a sessão no app.
      case 'unban': {
        await reactivateAccount(admin, targetUserId);
        await logAudit(admin, callerId, targetUserId, 'unban', null);
        return json({ ok: true });
      }

      case 'deactivate': {
        if (targetUserId === callerId) return json({ error: 'Você não pode desativar a própria conta.' }, 400);
        const reason = normalizeReason(body.reason);
        await deactivateAccount(admin, { targetUserId, adminId: callerId, adminEmail: userRes.user.email ?? null, reason });
        await logAudit(admin, callerId, targetUserId, 'deactivate', reason ? { reason } : null);
        return json({ ok: true });
      }

      case 'reactivate': {
        await reactivateAccount(admin, targetUserId);
        await logAudit(admin, callerId, targetUserId, 'reactivate', null);
        return json({ ok: true });
      }

      case 'confirmUser': {
        const { error } = await admin.auth.admin.updateUserById(targetUserId, { email_confirm: true });
        if (error) throw error;
        await logAudit(admin, callerId, targetUserId, 'confirmUser', null);
        return json({ ok: true });
      }

      case 'resetPassword': {
        const { data: target, error: getErr } = await admin.auth.admin.getUserById(targetUserId);
        if (getErr || !target?.user?.email) throw getErr || new Error('Usuário sem e-mail.');
        // O link vai só para o titular: quem está no painel não o vê nem o usa.
        const { error: sendErr } = await admin.auth.resetPasswordForEmail(target.user.email, { redirectTo: APP_URL });
        if (sendErr) {
          console.error('admin-users resetPassword:', errorText(sendErr));
          return json({ error: 'Não foi possível enviar o e-mail de redefinição agora. Tente de novo em instantes.' }, 502);
        }
        await logAudit(admin, callerId, targetUserId, 'resetPassword', null);
        return json({ ok: true, emailSent: true });
      }

      case 'updateProfile': {
        const fields = (body.fields as Record<string, unknown>) || {};
        const { data: target, error: getErr } = await admin.auth.admin.getUserById(targetUserId);
        if (getErr || !target?.user) throw getErr || new Error('Usuário não encontrado.');
        const mergedMetadata = { ...(target.user.user_metadata || {}), ...fields };
        const attrs: { user_metadata: Record<string, unknown>; email?: string; email_confirm?: boolean } = { user_metadata: mergedMetadata };
        // E-mail de login: troca direto (sem confirmação), a senha continua a mesma.
        const newEmail = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
        const emailChanged = !!newEmail && newEmail !== (target.user.email || '').toLowerCase();
        if (emailChanged) {
          if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(newEmail)) return json({ error: 'E-mail inválido.' }, 400);
          attrs.email = newEmail;
          attrs.email_confirm = true;
        }
        const { error: updErr } = await admin.auth.admin.updateUserById(targetUserId, attrs);
        if (updErr) {
          if ((updErr as { code?: string }).code === 'email_exists') return json({ error: 'Este e-mail já está em uso.' }, 409);
          throw updErr;
        }
        await logAudit(admin, callerId, targetUserId, 'updateProfile', emailChanged ? { ...fields, email: newEmail } : fields);
        // Grava mesmo sem troca no login: se esta parte falhou antes, salvar de novo acerta o perfil.
        if (newEmail) {
          const { error: profErr } = await admin.from('profiles').update({ email: newEmail }).eq('id', targetUserId);
          if (profErr) throw profErr;
        }
        // Aviso ao endereço antigo (melhor esforço): se a troca não foi pedida
        // pela pessoa, é por ele que ela fica sabendo.
        if (emailChanged && target.user.email) {
          const lang = langOf(target.user.user_metadata);
          await sendEmail(target.user.email, renderEmail(lang, emailChangedEmail(lang, newEmail, firstNameOf(target.user.user_metadata))), { kind: 'email-alterado' });
        }
        return json({ ok: true });
      }

      case 'deleteUser': {
        const { data: target } = await admin.auth.admin.getUserById(targetUserId);
        const workouts = await countWorkouts(admin, targetUserId);
        await deleteUserData(admin, targetUserId);

        const { error: authErr } = await admin.auth.admin.deleteUser(targetUserId);
        if (authErr) throw authErr;

        await logAccountDeletion(admin, 'admin', target?.user?.created_at, workouts);
        await logAudit(admin, callerId, targetUserId, 'deleteUser', null);
        return json({ ok: true });
      }

      default:
        return json({ error: `Ação desconhecida: ${action}` }, 400);
    }
  } catch (err) {
    console.error('admin-users error:', errorText(err));
    return json({ error: GENERIC_ERROR }, 500);
  }
});
