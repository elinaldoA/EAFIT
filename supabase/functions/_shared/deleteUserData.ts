// Apaga todos os dados de treino/perfil de um usuário (tabelas filhas antes
// das pais, por causa das FKs sem cascade — ver comentário do baseline
// schema). Usado tanto por delete-account (o próprio usuário se excluindo)
// quanto por admin-users/deleteUser (admin excluindo terceiro), pra nunca
// mais divergir sobre quais tabelas são limpas entre os dois fluxos.
// Não apaga a conta de auth em si — quem chama decide isso depois, já que
// delete-account e admin-users tratam esse passo de formas ligeiramente
// diferentes (self-service vs. admin).
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';

// Tabelas apagadas por coluna do usuário, filhas antes das pais. A maioria também
// tem on delete cascade para auth.users — a lista é explícita de propósito: a
// exclusão não depende de cada FK ter sido criada com cascade (já houve tabela
// que não tinha) e fica claro, num lugar só, tudo que guarda dado de pessoa.
// Quem é aluno E personal tem as duas colunas (trainer_id/client_id) limpas.
// app-react/src/data/userDataTables.test.js confere esta lista contra as
// migrations: tabela nova com FK para o usuário precisa entrar aqui (ou na
// lista de exceções do teste, com o motivo).
const USER_COLUMNS: [table: string, column: string][] = [
  ['progress_photos', 'user_id'], ['water_logs', 'user_id'], ['protein_logs', 'user_id'], ['nutrition_foods', 'user_id'], ['nutrition_plans', 'user_id'], ['nutrition_entries', 'user_id'],
  ['weight_logs', 'user_id'], ['achievements', 'user_id'], ['push_subscriptions', 'user_id'],
  ['exercise_discomfort', 'user_id'], ['exercise_notes', 'user_id'], ['exercise_muscles', 'user_id'], ['body_measurements', 'user_id'], ['daily_checkins', 'user_id'], ['sleep_logs', 'user_id'], ['incomplete_signup_emails', 'user_id'], ['injection_doses', 'user_id'], ['injection_treatments', 'user_id'], ['breathing_sessions', 'user_id'], ['fasting_logs', 'user_id'], ['supplement_logs', 'user_id'], ['supplements', 'user_id'], ['run_kudos', 'user_id'], ['run_photos', 'user_id'], ['segment_efforts', 'user_id'], ['segments', 'user_id'], ['runs', 'user_id'], ['walks', 'user_id'], ['rides', 'user_id'], ['run_shoes', 'user_id'], ['run_comments', 'user_id'], ['run_club_members', 'user_id'], ['run_clubs', 'owner_id'], ['run_challenge_members', 'user_id'], ['walk_challenge_members', 'user_id'], ['ride_challenge_members', 'user_id'], ['run_waitlist', 'user_id'], ['walk_waitlist', 'user_id'], ['live_shares', 'user_id'],
  ['challenge_members', 'user_id'],
  ['feed_reactions', 'user_id'], ['feed_events', 'user_id'], ['friend_profiles', 'user_id'],
  ['friendships', 'requester_id'], ['friendships', 'addressee_id'], ['friend_nudges', 'from_user'], ['friend_nudges', 'to_user'],
  ['run_social_events', 'from_user'], ['run_social_events', 'to_user'],
  ['run_club_events', 'from_user'], ['run_club_events', 'to_user'],
  ['feedback', 'user_id'], ['user_notifications', 'user_id'], ['notification_log', 'user_id'],
  ['client_errors', 'user_id'], ['admin_user_notes', 'user_id'], ['account_deactivations', 'user_id'],
  ['user_events', 'user_id'], ['user_client', 'user_id'], ['app_access_days', 'user_id'], ['app_access_log', 'user_id'], ['app_sessions', 'user_id'], ['app_installs', 'user_id'], ['app_install_baseline', 'user_id'], ['push_stale_log', 'user_id'], ['push_events', 'user_id'],['inactivity_surveys', 'user_id'], ['ambassador_referrals', 'user_id'], ['exercise_swaps', 'user_id'], ['survey_answers', 'user_id'], ['feed_reports', 'reporter'], ['feed_reports', 'reported_user'], ['admin_notify_prefs', 'user_id'], ['league_members', 'user_id'], ['league_results', 'user_id'],
  ['trainer_requests', 'user_id'], ['admin_access', 'admin_id'], ['admin_report_cards', 'admin_id'],
  ['appointment_reminder_log', 'recipient'], ['trainer_charge_reminder_log', 'recipient'],
  ['trainer_appointments', 'client_id'], ['trainer_appointments', 'trainer_id'],
  ['trainer_charges', 'client_id'], ['trainer_charges', 'trainer_id'],
  ['trainer_alert_log', 'client_id'], ['trainer_alert_log', 'trainer_id'],
  ['trainer_messages', 'client_id'], ['trainer_messages', 'trainer_id'],
  ['trainer_notes', 'client_id'], ['trainer_notes', 'trainer_id'],
  ['trainer_goals', 'client_id'], ['trainer_goals', 'trainer_id'],
  ['trainer_client_meta', 'client_id'], ['trainer_client_meta', 'trainer_id'],
  ['trainer_clients', 'client_id'], ['trainer_clients', 'trainer_id'],
  ['trainer_invite_signups', 'user_id'], ['trainer_invite_signups', 'trainer_id'],
  ['trainer_invites', 'trainer_id'], // convites da importação por planilha; os lotes (prova do aceite) ficam 12 meses, ver 20270424050000
  ['trainer_templates', 'trainer_id'], ['trainer_quick_replies', 'trainer_id'], ['trainer_scheduled_messages', 'trainer_id'], // o id do aluno em client_ids sai por trigger ao apagar trainer_clients (migration 20270202)
  ['trainer_settings', 'trainer_id'],
  ['trainers', 'user_id'],
];

export async function deleteUserData(admin: SupabaseClient, userId: string): Promise<void> {
  const { data: workouts, error: wErr } = await admin.from('workouts').select('id').eq('user_id', userId);
  if (wErr) throw wErr;
  const workoutIds = (workouts || []).map((w) => w.id);
  if (workoutIds.length) {
    const { error } = await admin.from('exercise_sets').delete().in('workout_id', workoutIds);
    if (error) throw error;
    const { error: logErr } = await admin.from('exercise_logs').delete().in('workout_id', workoutIds);
    if (logErr) throw logErr;
  }
  const { error: delWorkoutsErr } = await admin.from('workouts').delete().eq('user_id', userId);
  if (delWorkoutsErr) throw delWorkoutsErr;

  const { data: plans, error: pErr } = await admin.from('workout_plans').select('id').eq('user_id', userId);
  if (pErr) throw pErr;
  const planIds = (plans || []).map((p) => p.id);
  if (planIds.length) {
    const { data: days, error: dErr } = await admin.from('plan_days').select('id').in('plan_id', planIds);
    if (dErr) throw dErr;
    const dayIds = (days || []).map((d) => d.id);
    if (dayIds.length) {
      const { error } = await admin.from('plan_exercises').delete().in('plan_day_id', dayIds);
      if (error) throw error;
    }
    const { error: delDaysErr } = await admin.from('plan_days').delete().in('plan_id', planIds);
    if (delDaysErr) throw delDaysErr;
  }
  const { error: delPlansErr } = await admin.from('workout_plans').delete().eq('user_id', userId);
  if (delPlansErr) throw delPlansErr;

  for (const [table, column] of USER_COLUMNS) {
    const { error } = await admin.from(table).delete().eq(column, userId);
    if (error) throw error;
  }

  // Convites que um personal fez para o e-mail desta pessoa (não têm o id dela:
  // o banco acha pelo HMAC do e-mail). Precisa vir antes de apagar o login.
  const { error: inviteErr } = await admin.rpc('ops_forget_trainer_invites', { p_user: userId });
  if (inviteErr) throw inviteErr;

  // O registro de auditoria fica (é do admin), mas o conteúdo das ações sobre
  // esta pessoa (ex.: campos de perfil editados) é dado pessoal: limpa.
  const { error: auditErr } = await admin.from('admin_audit_log').update({ details: null }).eq('target_user_id', userId);
  if (auditErr) throw auditErr;

  const { data: files, error: listErr } = await admin.storage.from('progress-photos').list(userId);
  if (listErr) throw listErr;
  if (files?.length) {
    const { error: removeErr } = await admin.storage.from('progress-photos').remove(files.map((f) => `${userId}/${f.name}`));
    if (removeErr) throw removeErr;
  }

  // Fotos de corrida: <dono>/<corrida>/<arquivo> — uma pasta por corrida.
  const { data: runFolders, error: runListErr } = await admin.storage.from('run-photos').list(userId);
  if (runListErr) throw runListErr;
  for (const folder of runFolders || []) {
    const { data: runFiles, error: runFilesErr } = await admin.storage.from('run-photos').list(`${userId}/${folder.name}`);
    if (runFilesErr) throw runFilesErr;
    if (runFiles?.length) {
      const { error: runRemoveErr } = await admin.storage.from('run-photos').remove(runFiles.map((f) => `${userId}/${folder.name}/${f.name}`));
      if (runRemoveErr) throw runRemoveErr;
    }
  }

  const { error: profileErr } = await admin.from('profiles').delete().eq('id', userId);
  if (profileErr) throw profileErr;
}
