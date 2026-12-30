import { useCallback, useEffect, useState } from 'react';
import { useConfirm, usePrompt } from '../context/confirmContext';
import { fetchAllRows } from '../lib/paged';
import { useNavigate, useParams } from 'react-router-dom';
import { db } from '../lib/supabase';
import { useAdminAuth } from '../context/useAdminAuth';
import { toCsv, downloadCsv } from '../lib/csv';
import Loading from '../components/Loading';
import {
  formatDate, callAdminAction, computePersonalRecords, callGeneratePlan, withSignedPhotos, fixWorkoutSet, deleteWorkout,
  profileFormFromMetadata, profileFieldsToSave,
} from '../lib/userDetailHelpers';
import { downloadUserExport } from '../lib/userExport';
import { buildPlanExport, downloadPlanFile, importPlanForUser, logPlanExport } from '../lib/workoutPlanFile';
import UserProfileTab from './UserProfileTab';
import UserWorkoutsTab from './UserWorkoutsTab';
import UserActionsTab from './UserActionsTab';
import RequireArea from '../components/RequireArea';
import HealthHidden from '../components/HealthHidden';
import { useAdminAccess } from '../context/useAdminAccess';
import UserNotesTab from './UserNotesTab';
import UserAppViewTab from './UserAppViewTab';
import LoadError from '../components/LoadError';
import { todaySp } from '../lib/geo';

// O que a ficha diz que não carregou, na ordem da tela.
const PARTS = {
  plano: 'plano de treino', treinos: 'treinos', recordes: 'recordes', dor: 'dores', conquistas: 'conquistas',
  fotos: 'fotos', peso: 'peso', agua: 'água', proteina: 'nutrição', refeicoes: 'diário', atalhos: 'alimentos próprios',
  push: 'notificações', desativacao: 'situação da conta', personal: 'personal',
};

export default function UserDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { adminUser } = useAdminAuth();
  const seesHealth = useAdminAccess().can('users');
  const confirm = useConfirm();
  const prompt = usePrompt();

  const [detail, setDetail] = useState(null);
  const [activePlan, setActivePlan] = useState(null);
  const [workouts, setWorkouts] = useState([]);
  const [waterLogs, setWaterLogs] = useState([]);
  const [proteinLogs, setProteinLogs] = useState([]);
  const [nutritionEntries, setNutritionEntries] = useState([]);
  const [nutritionFoods, setNutritionFoods] = useState([]);
  const [weightLogs, setWeightLogs] = useState([]);
  const [personalRecords, setPersonalRecords] = useState([]);
  const [discomfortLogs, setDiscomfortLogs] = useState([]);
  const [achievements, setAchievements] = useState([]);
  const [progressPhotos, setProgressPhotos] = useState([]);
  const [pushCount, setPushCount] = useState(0);
  const [deactivation, setDeactivation] = useState(null);
  const [expandedWorkoutId, setExpandedWorkoutId] = useState(null);
  const [workoutSets, setWorkoutSets] = useState({});
  const [setsLoading, setSetsLoading] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [tab, setTab] = useState('perfil');
  const [busy, setBusy] = useState(false);
  const [actionMsg, setActionMsg] = useState('');
  const [form, setForm] = useState(null);
  const [trainerCode, setTrainerCode] = useState(null);
  const [failed, setFailed] = useState({});
  const [trainerFailed, setTrainerFailed] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [{ data: userRows, error: userErr }, plan, w, wa, we, disc, ach, photos, push, deact, pr, ne, nf] = await Promise.all([
        db.rpc('admin_get_user', { target: id }),
        db.from('workout_plans')
          .select('id, name, start_date, end_date, duration_weeks, plan_days(id, dia, foco, order_index, plan_exercises(id, nome, series, reps, descanso, tecnica, grupo, aquecimento, is_post_workout, order_index))')
          .eq('user_id', id).eq('is_active', true).maybeSingle(),
        db.from('workouts').select('id, workout_date, day_of_week, completed, duration_seconds').eq('user_id', id).order('workout_date', { ascending: false }).limit(20),
        db.from('water_logs').select('id, log_date, amount_ml').eq('user_id', id).order('log_date', { ascending: false }).limit(20),
        db.from('weight_logs').select('id, log_date, weight').eq('user_id', id).order('log_date', { ascending: false }).limit(20),
        db.from('exercise_discomfort').select('id, exercise_name, log_date, severity, note').eq('user_id', id).order('log_date', { ascending: false }).limit(30),
        db.from('achievements').select('id, badge_id, unlocked_at').eq('user_id', id).order('unlocked_at', { ascending: false }),
        db.from('progress_photos').select('id, photo_date, image_data, storage_path, note').eq('user_id', id).order('photo_date', { ascending: false }).limit(12),
        db.from('push_subscriptions').select('id', { count: 'exact', head: true }).eq('user_id', id),
        db.from('account_deactivations').select('reason, deactivated_by_email, deactivated_at').eq('user_id', id).maybeSingle(),
        db.from('protein_logs').select('id, log_date, amount_g, kcal, carbs_g, fat_g').eq('user_id', id).order('log_date', { ascending: false }).limit(20),
        db.from('nutrition_entries').select('id, log_date, meal, name, protein_g, kcal, carbs_g, fat_g').eq('user_id', id).order('created_at', { ascending: false }).limit(40),
        db.from('nutrition_foods').select('id, name, protein_g, kcal, carbs_g, fat_g').eq('user_id', id).order('created_at', { ascending: false }),
      ]);
      if (userErr) throw userErr;

      // Todas as séries concluídas do aluno, em páginas: um aluno antigo passa de 1.000
      // séries (o corte do servidor derrubava recordes) e a lista de ids de treino na URL
      // (.in) estourava o tamanho permitido.
      let setsFailed = false;
      const allSets = await fetchAllRows(() => db
        .from('exercise_sets').select('exercise_name, carga, reps, workouts!inner(user_id)')
        .eq('workouts.user_id', id).eq('completed', true).not('carga', 'is', null)
        .order('id')).catch(() => { setsFailed = true; return []; });
      const personalRecordsComputed = computePersonalRecords(allSets);
      const row = userRows?.[0];
      if (!row) throw new Error('Usuário não encontrado.');
      setDetail(row);
      // Cada consulta que falha é marcada: a tela não pode mostrar "sem registros" no lugar do erro.
      const results = {
        plano: plan, treinos: w, agua: wa, peso: we, dor: disc, conquistas: ach, fotos: photos,
        push, desativacao: deact, proteina: pr, refeicoes: ne, atalhos: nf,
      };
      setFailed({
        ...Object.fromEntries(Object.entries(results).map(([key, r]) => [key, !!r.error])),
        recordes: setsFailed,
      });
      const md = row.user_metadata || {};
      setForm({ ...profileFormFromMetadata(md), email: row.email || '' });
      const rawPlan = plan.data;
      setActivePlan(rawPlan ? {
        ...rawPlan,
        plan_days: [...(rawPlan.plan_days || [])]
          .sort((a, b) => a.order_index - b.order_index)
          .map(d => ({ ...d, plan_exercises: [...(d.plan_exercises || [])].sort((a, b) => a.order_index - b.order_index) })),
      } : null);
      setWorkouts(w.data || []);
      setWaterLogs(wa.data || []);
      setProteinLogs(pr.data || []);
      setNutritionEntries(ne.data || []);
      setNutritionFoods(nf.data || []);
      setWeightLogs(we.data || []);
      setPersonalRecords(personalRecordsComputed);
      setDiscomfortLogs(disc.data || []);
      setAchievements(ach.data || []);
      setProgressPhotos(await withSignedPhotos(photos.data));
      setPushCount(push.count || 0);
      setDeactivation(deact.data || null);
      setExpandedWorkoutId(null);
      setWorkoutSets({});
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => { load(); }, [load]);

  const loadTrainer = useCallback(async () => {
    const { data, error: trainerErr } = await db.from('trainers').select('code').eq('user_id', id).maybeSingle();
    setTrainerFailed(!!trainerErr);
    setTrainerCode(data?.code ?? null);
  }, [id]);
  useEffect(() => { loadTrainer(); }, [loadTrainer]);

  // Excluir, redefinir senha, confirmar e trocar o e-mail sempre pedem o código;
  // contra outro admin, também o que tira o acesso. O servidor confere o mesmo (admin-users).
  function needsReauth(action, extra) {
    if (['deleteUser', 'resetPassword', 'confirmUser'].includes(action)) return true;
    if (action === 'updateProfile') return !!extra?.email && extra.email.toLowerCase() !== (detail?.email || '').toLowerCase();
    if (!detail?.is_admin || id === adminUser?.id) return false;
    return ['ban', 'deactivate'].includes(action);
  }

  async function runAction(action, extra, confirmMsg) {
    if (needsReauth(action, extra)) {
      const message = confirmMsg || (action === 'resetPassword'
        ? `Enviar para ${detail.email} o link de redefinição de senha?`
        : `Esta ação mexe no acesso da conta ${detail.email}. Continuar?`);
      if (!await confirm({ title: 'Confirmar', message, danger: true, reauth: true })) return;
    } else if (confirmMsg && !await confirm(confirmMsg)) return;
    setBusy(true);
    setActionMsg('');
    try {
      const result = await callAdminAction(action, id, extra);
      if (action === 'deleteUser') {
        navigate('/users');
        return;
      }
      setActionMsg(result?.emailSent ? 'Link de redefinição enviado para o e-mail do usuário.' : 'Ação concluída.');
      await load();
    } catch (err) {
      setActionMsg(`Erro: ${err.message}`);
    } finally {
      setBusy(false);
    }
  }

  // O prompt do motivo já serve de confirmação: cancelar não desativa.
  async function handleDeactivate() {
    const reason = await prompt({
      title: 'Desativar esta conta?',
      message: 'O login fica bloqueado e a conta sai de e-mails, notificações e comunidade. '
        + 'Os dados são mantidos e você pode reativar depois.',
      label: 'Motivo (opcional, fica no registro de auditoria)',
      required: false, confirmLabel: 'Desativar', danger: true,
    });
    if (reason === null) return;
    return runAction('deactivate', { reason: reason.trim() });
  }

  async function handleSaveProfile(e) {
    e.preventDefault();
    const { email, ...rest } = profileFieldsToSave(form);
    await runAction('updateProfile', { fields: rest, email: (email || '').trim() });
  }

  // RPC admin_set_is_admin (em vez da edge function admin-users: não é ação da
  // GoTrue Admin API): confere superadmin, código recente e último superadmin
  // e grava a auditoria na mesma transação.
  async function handleToggleAdmin() {
    const makeAdmin = !detail.is_admin;
    if (!await confirm({ title: makeAdmin ? 'Tornar administrador' : 'Remover administrador', message: makeAdmin ? 'Tornar este usuário admin? Ele passa a ver dados de todos os usuários.' : 'Remover acesso de admin deste usuário?', confirmLabel: makeAdmin ? 'Tornar admin' : 'Remover acesso', danger: !makeAdmin, reauth: true })) return;
    setBusy(true);
    setActionMsg('');
    try {
      const { error } = await db.rpc('admin_set_is_admin', { p_target: id, p_on: makeAdmin });
      if (error) throw error;
      setActionMsg('Ação concluída.');
      await load();
    } catch (err) {
      setActionMsg(`Erro: ${err.message}`);
    } finally {
      setBusy(false);
    }
  }

  // Personal trainer: a função admin_set_trainer cria/remove o registro em
  // public.trainers (e encerra os vínculos ao remover). Não há como alguém se
  // tornar personal sozinho.
  async function handleToggleTrainer() {
    if (trainerFailed) {
      setActionMsg('Erro: não foi possível saber se esta conta já é personal. Tente carregar de novo.');
      return;
    }
    const makeTrainer = !trainerCode;
    if (!await confirm({
      title: makeTrainer ? 'Liberar Personal Trainer' : 'Remover Personal Trainer',
      message: makeTrainer
        ? 'Liberar o ambiente de Personal Trainer para este usuário?'
        : 'Remover o acesso de Personal Trainer? Os vínculos com alunos serão encerrados.',
      confirmLabel: makeTrainer ? 'Liberar' : 'Remover acesso', danger: !makeTrainer, reauth: !makeTrainer,
    })) return;
    setBusy(true);
    setActionMsg('');
    try {
      const { error } = await db.rpc('admin_set_trainer_audited', { p_user: id, p_on: makeTrainer });
      if (error) throw error;
      setActionMsg('Ação concluída.');
      await loadTrainer();
    } catch (err) {
      setActionMsg(`Erro: ${err.message}`);
    } finally {
      setBusy(false);
    }
  }

  async function handleGeneratePlan(confirmMsg) {
    if (!await confirm(confirmMsg)) return;
    setBusy(true);
    setActionMsg('');
    try {
      await callGeneratePlan(id);
      setActionMsg('Ação concluída.');
      await load();
    } catch (err) {
      setActionMsg(`Erro: ${err.message}`);
    } finally {
      setBusy(false);
    }
  }

  async function toggleWorkoutDetail(workoutId) {
    if (expandedWorkoutId === workoutId) {
      setExpandedWorkoutId(null);
      return;
    }
    setExpandedWorkoutId(workoutId);
    if (workoutSets[workoutId]) return;
    setSetsLoading(true);
    try {
      const { data, error } = await db.from('exercise_sets')
        .select('id, exercise_name, set_number, carga, reps, completed')
        .eq('workout_id', workoutId)
        .order('exercise_name', { ascending: true })
        .order('set_number', { ascending: true });
      if (error) throw error;
      setWorkoutSets(prev => ({ ...prev, [workoutId]: data || [] }));
    } catch (err) {
      setActionMsg(`Erro: ${err.message}`);
    } finally {
      setSetsLoading(false);
    }
  }

  // Suporte: corrige a carga/reps de uma série digitada errada.
  async function handleFixSet(workoutId, set, fields) {
    setActionMsg('');
    try {
      await fixWorkoutSet(set, fields, adminUser?.id, id);
      setWorkoutSets(prev => ({ ...prev, [workoutId]: prev[workoutId].map(s => (s.id === set.id ? { ...s, ...fields } : s)) }));
      setActionMsg('Série corrigida.');
    } catch (err) {
      setActionMsg(`Erro: ${err.message}`);
    }
  }

  async function handleDeleteWorkout(workout) {
    if (!await confirm(`Apagar o treino de ${workout.workout_date} e todas as séries dele? Não dá para desfazer.`)) return;
    setActionMsg('');
    try {
      await deleteWorkout(workout, adminUser?.id, id);
      setActionMsg('Treino apagado.');
      await load();
    } catch (err) {
      setActionMsg(`Erro: ${err.message}`);
    }
  }

  function handleExportPlan() {
    if (!activePlan) return;
    const data = buildPlanExport(activePlan);
    const slug = data.name.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'plano';
    downloadPlanFile(`plano_${slug}.json`, data);
    logPlanExport(id, adminUser?.id, data.name);
    setActionMsg('Plano exportado.');
  }

  // Devolve true quando gravou (a aba fecha o resumo da importação).
  async function handleImportPlan(plan, activate) {
    const current = failed.plano ? 'o plano ativo, se houver (ele não carregou)' : activePlan && `o plano ativo atual (“${activePlan.name}”)`;
    if (activate && current && !await confirm(`Ativar “${plan.name}” vai substituir ${current}. Continuar?`)) return false;
    setActionMsg('');
    try {
      await importPlanForUser(id, plan, { activate, adminId: adminUser?.id });
      setActionMsg(activate ? 'Plano importado e ativado.' : 'Plano importado (inativo).');
      await load();
      return true;
    } catch (err) {
      setActionMsg(`Erro: ${err.message}`);
      return false;
    }
  }

  async function handleExportData() {
    setBusy(true);
    setActionMsg('');
    try {
      const incomplete = await downloadUserExport(id, detail, adminUser?.id);
      setActionMsg(incomplete.length ? `Arquivo gerado, mas sem: ${incomplete.join(', ')}.` : 'Arquivo gerado.');
    } catch (err) {
      setActionMsg(`Erro: ${err.message}`);
    } finally {
      setBusy(false);
    }
  }

  function exportTreinos() {
    downloadCsv(`treinos_${id}.csv`, toCsv(workouts, [
      { key: 'workout_date', label: 'Data' }, { key: 'day_of_week', label: 'Dia' },
      { key: 'completed', label: 'Concluido' }, { key: 'duration_seconds', label: 'DuracaoSegundos' },
    ]));
  }

  if (loading) return <Loading />;
  if (error) return <LoadError message={error} />;

  const isBanned = detail.banned_until && new Date(detail.banned_until) > new Date();
  const md = detail.user_metadata || {};
  const hasProfile = Number(md.peso) > 0 && Number(md.altura) > 0;
  const fullName = [md.nome, md.sobrenome].filter(Boolean).join(' ').trim();
  const missing = Object.keys(PARTS)
    .filter(key => (key === 'personal' ? trainerFailed : failed[key]))
    .map(key => PARTS[key]);

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">{fullName || detail.email}</h1>
          {fullName && <p className="page-subtitle" style={{ margin: '2px 0 4px' }}>{detail.email}{md.apelido ? ` · "${md.apelido}"` : ''}</p>}
          <p className="user-detail__meta">
            Criado em {formatDate(detail.created_at)} · Último login {formatDate(detail.last_sign_in_at)}
            {seesHealth && <>{' · '}{failed.push ? '⚠️ push não carregou' : pushCount > 0 ? `📲 ${pushCount} dispositivo(s) com push ativo` : '📴 sem push ativo'}</>}
            {md.trainingHour !== undefined && md.trainingHour !== null && <>{' · '}⏰ treina por volta das {String(md.trainingHour).padStart(2, '0')}h</>}
            {' · '}{md.termsAcceptedAt ? `Aceitou os termos em ${formatDate(md.termsAcceptedAt)}` : 'Sem registro de aceite dos termos'}
            {md.pausedUntil && md.pausedUntil >= todaySp() && (
              <span className="badge badge--warning">⏸ pausado até {md.pausedUntil.split('-').reverse().slice(0, 2).join('/')}</span>
            )}
            {detail.is_admin && <span className="badge badge--admin">admin</span>}
            {deactivation && <span className="badge badge--danger">desativado</span>}
            {!deactivation && isBanned && <span className="badge badge--danger">banido</span>}
          </p>
        </div>
      </div>

      <div className="tabs">
        {['perfil', 'treinos', 'app', 'notas', 'acoes'].map(t => (
          <button
            key={t}
            className={`tabs__btn ${tab === t ? 'tabs__btn--active' : ''}`}
            onClick={() => setTab(t)}
          >
            {t === 'perfil' ? 'Perfil' : t === 'treinos' ? 'Treinos' : t === 'app' ? 'Visão do app' : t === 'notas' ? 'Notas' : 'Ações'}
          </button>
        ))}
      </div>

      {!seesHealth && <HealthHidden />}

      {missing.length > 0 && (
        <LoadError message={`Não foi possível carregar: ${missing.join(', ')}.`} onRetry={() => { load(); loadTrainer(); }} />
      )}

      {actionMsg && <p className={`form-msg ${actionMsg.startsWith('Erro') ? 'form-msg--error' : 'form-msg--ok'}`} role={actionMsg.startsWith('Erro') ? 'alert' : 'status'}>{actionMsg}</p>}

      {tab === 'perfil' && (
        <UserProfileTab
          userId={id} detail={detail} failed={failed}
          form={form} setForm={setForm} busy={busy} onSaveProfile={handleSaveProfile}
          achievements={achievements} progressPhotos={progressPhotos}
          weightLogs={weightLogs} waterLogs={waterLogs} proteinLogs={proteinLogs} nutritionEntries={nutritionEntries} nutritionFoods={nutritionFoods}
        />
      )}

      {tab === 'treinos' && (
        <UserWorkoutsTab
          activePlan={activePlan} workouts={workouts} failed={failed}
          expandedWorkoutId={expandedWorkoutId} workoutSets={workoutSets} setsLoading={setsLoading}
          onToggleWorkoutDetail={toggleWorkoutDetail} onExportTreinos={exportTreinos}
          personalRecords={personalRecords} discomfortLogs={discomfortLogs}
          onFixSet={handleFixSet} onDeleteWorkout={handleDeleteWorkout}
          onExportPlan={handleExportPlan} onImportPlan={handleImportPlan}
        />
      )}

      {tab === 'app' && <UserAppViewTab userId={id} plan={activePlan} metadata={md} />}

      {tab === 'notas' && <UserNotesTab userId={id} adminUser={adminUser} />}

      {tab === 'acoes' && (
        <RequireArea area="users"><UserActionsTab
          detail={detail} adminUser={adminUser} busy={busy}
          isBanned={isBanned} hasProfile={hasProfile}
          onRunAction={runAction} onToggleAdmin={handleToggleAdmin} onGeneratePlan={handleGeneratePlan}
          trainerCode={trainerCode} onToggleTrainer={handleToggleTrainer}
          onExportData={handleExportData}
          deactivation={deactivation} onDeactivate={handleDeactivate}
        /></RequireArea>
      )}
    </div>
  );
}
