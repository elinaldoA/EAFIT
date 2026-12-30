// Apaga de fato todos os dados do usuário autenticado e a própria conta de
// login. Roda com o JWT do usuário (verify_jwt padrão do Supabase) só para
// identificar quem está chamando; as exclusões em si usam a service role
// porque tabelas filhas (exercise_sets, plan_days, plan_exercises) não têm
// user_id direto e dependem de deletar via os ids do pai.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { corsHeadersFor } from '../_shared/cors.ts';
import { isLastSuperadmin } from '../_shared/adminGuard.ts';
import { hasRecentLogin } from '../_shared/recentLogin.ts';
import { errorText, GENERIC_ERROR } from '../_shared/errors.ts';
import { deleteUserData } from '../_shared/deleteUserData.ts';
import { countWorkouts, logAccountDeletion } from '../_shared/accountDeletion.ts';
import { sendEmail } from '../_shared/email.ts';
import { renderEmail } from '../_shared/emailLayout.ts';
import { accountDeletedEmail, firstNameOf } from '../_shared/emailTexts.ts';
import { langOf } from '../_shared/lang.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY')!;
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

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
  const userId = userRes.user.id;
  // Excluir não tem volta: sessão antiga (aparelho largado, token copiado) não basta.
  if (!hasRecentLogin(authHeader)) {
    return json({ error: 'reauth_required: saia, entre de novo e repita a exclusão.', code: 'reauth_required' }, 403);
  }

  const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);

  try {
    // O painel não pode ficar sem dono. Conferido antes de apagar qualquer coisa.
    const { data: supers, error: supersErr } = await admin.from('profiles').select('id').eq('is_admin', true).eq('admin_role', 'superadmin');
    if (supersErr) throw supersErr;
    if (isLastSuperadmin((supers || []).map((r) => r.id as string), userId)) {
      return json({ error: 'Esta é a única conta superadmin do painel. Passe o papel para outra pessoa antes de excluir.' }, 403);
    }

    const workouts = await countWorkouts(admin, userId);
    await deleteUserData(admin, userId);

    const { error: authErr } = await admin.auth.admin.deleteUser(userId);
    if (authErr) throw authErr;

    await logAccountDeletion(admin, 'self', userRes.user.created_at, workouts);
    // Confirmação por e-mail (melhor esforço): o endereço vem da sessão de quem
    // pediu, lido antes da exclusão; falha aqui não desfaz nada.
    if (userRes.user.email) {
      const lang = langOf(userRes.user.user_metadata);
      await sendEmail(userRes.user.email, renderEmail(lang, accountDeletedEmail(lang, firstNameOf(userRes.user.user_metadata))), { kind: 'exclusao' });
    }
    return json({ ok: true });
  } catch (err) {
    console.error('delete-account error:', errorText(err));
    return json({ error: GENERIC_ERROR }, 500);
  }
});
