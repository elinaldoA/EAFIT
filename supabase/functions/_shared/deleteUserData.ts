// Apaga todos os dados de treino/perfil de um usuário (tabelas filhas antes
// das pais, por causa das FKs sem cascade — ver comentário do baseline
// schema). Usado tanto por delete-account (o próprio usuário se excluindo)
// quanto por admin-users/deleteUser (admin excluindo terceiro), pra nunca
// mais divergir sobre quais tabelas são limpas entre os dois fluxos.
// Não apaga a conta de auth em si — quem chama decide isso depois, já que
// delete-account e admin-users tratam esse passo de formas ligeiramente
// diferentes (self-service vs. admin).
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { chunks, fetchAll, fetchAllIn } from './paginate.ts';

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

// Arquivos de uma pasta do Storage. A listagem vem de 100 em 100 e corta o resto
// sem avisar: busca todas as páginas antes de apagar.
const STORAGE_PAGE = 100;
async function listAll(admin: SupabaseClient, bucket: string, prefix: string): Promise<string[]> {
  const names: string[] = [];
  for (let offset = 0; ; offset += STORAGE_PAGE) {
    const { data, error } = await admin.storage.from(bucket)
      .list(prefix, { limit: STORAGE_PAGE, offset, sortBy: { column: 'name', order: 'asc' } });
    if (error) throw error;
    names.push(...(data ?? []).map((f) => f.name));
    if ((data?.length ?? 0) < STORAGE_PAGE) return names;
  }
}

async function removeFiles(admin: SupabaseClient, bucket: string, folder: string): Promise<void> {
  const paths = (await listAll(admin, bucket, folder)).map((name) => `${folder}/${name}`);
  for (const chunk of chunks(paths)) {
    const { error } = await admin.storage.from(bucket).remove(chunk);
    if (error) throw error;
  }
}

async function ownedIds(admin: SupabaseClient, table: string, userId: string): Promise<string[]> {
  const { data, error } = await fetchAll<{ id: string }>((from, to) =>
    admin.from(table).select('id').eq('user_id', userId).order('id').range(from, to));
  if (error) throw error;
  return data!.map((r) => r.id);
}

export async function deleteUserData(admin: SupabaseClient, userId: string): Promise<void> {
  const workoutIds = await ownedIds(admin, 'workouts', userId);
  for (const ids of chunks(workoutIds)) {
    const { error } = await admin.from('exercise_sets').delete().in('workout_id', ids);
    if (error) throw error;
    const { error: logErr } = await admin.from('exercise_logs').delete().in('workout_id', ids);
    if (logErr) throw logErr;
  }
  const { error: delWorkoutsErr } = await admin.from('workouts').delete().eq('user_id', userId);
  if (delWorkoutsErr) throw delWorkoutsErr;

  const planIds = await ownedIds(admin, 'workout_plans', userId);
  if (planIds.length) {
    const { data: days, error: dErr } = await fetchAllIn<{ id: string }, string>(planIds, (ids, from, to) =>
      admin.from('plan_days').select('id').in('plan_id', ids).order('id').range(from, to));
    if (dErr) throw dErr;
    for (const ids of chunks(days!.map((d) => d.id))) {
      const { error } = await admin.from('plan_exercises').delete().in('plan_day_id', ids);
      if (error) throw error;
    }
    for (const ids of chunks(planIds)) {
      const { error } = await admin.from('plan_days').delete().in('plan_id', ids);
      if (error) throw error;
    }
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

  await removeFiles(admin, 'progress-photos', userId);
  // Foto de perfil: bucket público, não pode sobrar depois da exclusão.
  await removeFiles(admin, 'avatars', userId);
  // Fotos de corrida: <dono>/<corrida>/<arquivo> — uma pasta por corrida.
  for (const folder of await listAll(admin, 'run-photos', userId)) {
    await removeFiles(admin, 'run-photos', `${userId}/${folder}`);
  }

  const { error: profileErr } = await admin.from('profiles').delete().eq('id', userId);
  if (profileErr) throw profileErr;
}
