// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup, act } from '@testing-library/react';

const { auth, workout, appConfig, mockToast, weight, plans, templates, invite } = vi.hoisted(() => ({
  auth: {},
  workout: {},
  appConfig: { config: { flags: {} } },
  mockToast: vi.fn(),
  weight: { fetchWeightLogs: vi.fn(), upsertWeightLog: vi.fn() },
  plans: { createGeneratedPlan: vi.fn(), listPlans: vi.fn(), undoGeneratedPlan: vi.fn() },
  templates: { generatePlan: vi.fn() },
  invite: { shareInvite: vi.fn() },
}));

vi.mock('../lib/supabase', () => ({ db: {} }));
vi.mock('../context/useAuth', () => ({ useAuth: () => auth }));
vi.mock('../context/useAppConfig', () => ({ useAppConfig: () => appConfig }));
vi.mock('../context/useWorkout', () => ({ useWorkout: () => workout }));
vi.mock('../context/useToast', () => ({ useToast: () => mockToast }));
vi.mock('../context/useAvatar', () => ({ useAvatar: () => ({ avatarData: null, setAvatarData: vi.fn() }) }));
vi.mock('../hooks/useProfileData', () => ({
  useProfileData: () => ({ stats: {}, weightLogs: [], setWeightLogs: vi.fn() }),
}));
vi.mock('../hooks/useReminders', () => ({ useReminders: () => [false, vi.fn()] }));
vi.mock('../lib/weightLog', () => weight);
vi.mock('../lib/workoutPlans', () => plans);
vi.mock('../data/workoutTemplates', () => templates);
vi.mock('../lib/invite', () => invite);
vi.mock('../lib/tutorial', () => ({ startTutorial: vi.fn() }));
vi.mock('../lib/avatar', () => ({ saveAvatar: vi.fn() }));
vi.mock('../modules/corrida/runs', async orig => ({ ...(await orig()), fetchRuns: vi.fn(async () => []) }));
vi.mock('../data/treinoData', async (importOriginal) => ({ ...(await importOriginal()), todayDate: () => '2026-10-07' }));

// Seções viram stubs que expõem só o que a página passa a elas (dados e ações).
vi.mock('../components/CollapsibleCard', () => ({
  default: ({ title, summary, children }) => (
    <div data-testid={`card-${title}`}><h3>{title}</h3><span data-testid={`summary-${title}`}>{summary}</span>{children}</div>
  ),
}));
vi.mock('../components/ProfileHeader', () => ({ default: ({ runStats }) => <div data-testid="header" data-run={runStats ? JSON.stringify(runStats) : ''} /> }));
vi.mock('../components/ProfileFeedbackSection', () => ({ default: () => <div data-testid="feedback" /> }));
vi.mock('../components/ProfilePauseSection', () => ({ default: () => null }));
vi.mock('../components/ProfileTrainerSection', () => ({ default: () => null }));
vi.mock('../components/LanguageSwitch', () => ({ default: () => null }));
vi.mock('../components/ProfilePreferencesSection', () => ({
  NotificationsSection: ({ running }) => <div data-testid="notifications" data-running={String(!!running)} />,
  ExportSection: () => null,
  CoachSection: () => null,
}));
vi.mock('../components/ProfileTrainerRequestSection', () => ({ default: () => null }));
vi.mock('../components/ProfilePersonalSection', () => ({
  default: ({ nome, setNome, onSave }) => (
    <div>
      <input aria-label="nome" value={nome} onChange={e => setNome(e.target.value)} />
      <button onClick={onSave}>salvar pessoais</button>
    </div>
  ),
}));
vi.mock('../components/ProfileBodySection', () => ({
  default: ({ peso, setPeso, altura, setAltura, onSave, showTraining, errors = {}, onFieldChange, imcInvite, onAcceptImcInvite, onDismissImcInvite }) => (
    <div data-show-training={String(showTraining)}>
      <input id="profilePeso" aria-label="peso" value={peso} onChange={e => { setPeso(e.target.value); onFieldChange('peso'); }} />
      <input id="profileAltura" aria-label="altura" value={altura} onChange={e => { setAltura(e.target.value); onFieldChange('altura'); }} />
      {Object.entries(errors).filter(([, m]) => m).map(([field, m]) => <p key={field} data-testid={`erro-${field}`}>{m}</p>)}
      <button onClick={onSave}>salvar corpo</button>
      {imcInvite && <div data-testid="convite-imc"><button onClick={onAcceptImcInvite}>aceitar convite</button><button onClick={onDismissImcInvite}>agora não</button></div>}
    </div>
  ),
}));
vi.mock('../components/ProfileWorkoutPrefsSection', () => ({
  default: ({ meta, setMeta, onSave, onRegeneratePlan }) => (
    <div>
      <input aria-label="meta principal" value={meta} onChange={e => setMeta(e.target.value)} />
      <button onClick={onSave}>salvar treino</button>
      <button onClick={onRegeneratePlan}>gerar treino</button>
    </div>
  ),
}));
vi.mock('../components/ProfileGoalsSection', () => ({
  WeeklyGoalSection: ({ weeklyGoal, setWeeklyGoal, onSave }) => (
    <div>
      <input aria-label="meta semanal" value={weeklyGoal} onChange={e => setWeeklyGoal(e.target.value)} />
      <button onClick={onSave}>salvar meta semanal</button>
    </div>
  ),
  MacrosSection: ({ macroAgua, setMacroAgua, onSave }) => (
    <div>
      <input aria-label="meta de água" value={macroAgua} onChange={e => setMacroAgua(e.target.value)} />
      <button onClick={onSave}>salvar meta de água</button>
    </div>
  ),
}));
vi.mock('../components/ProfileAccountSection', () => ({
  default: ({ newEmail, setNewEmail, onUpdateEmail, newPassword, setNewPassword, onUpdatePassword, onDeleteAccount }) => (
    <div>
      <input aria-label="novo e-mail" value={newEmail} onChange={e => setNewEmail(e.target.value)} />
      <button onClick={onUpdateEmail}>trocar e-mail</button>
      <input aria-label="nova senha" value={newPassword} onChange={e => setNewPassword(e.target.value)} />
      <button onClick={onUpdatePassword}>trocar senha</button>
      <button onClick={onDeleteAccount}>excluir conta</button>
    </div>
  ),
}));

import PerfilPage from './PerfilPage';

const USER = { id: 'u1', user_metadata: { nome: 'Ana', peso: '70', altura: '175', meta: 'massa', nivel: 'intermediario' } };

function type(label, value) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

afterEach(cleanup);

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  appConfig.config = { flags: {} };
  Object.assign(auth, {
    user: USER,
    logout: vi.fn(),
    updateProfile: vi.fn().mockResolvedValue({ error: null }),
    updateEmail: vi.fn().mockResolvedValue({}),
    updatePassword: vi.fn().mockResolvedValue({}),
    deleteAccount: vi.fn().mockResolvedValue({}),
  });
  Object.assign(workout, { markPending: vi.fn(), refreshPlan: vi.fn().mockResolvedValue(undefined), planByTrainer: false });
  weight.fetchWeightLogs.mockResolvedValue([]);
  weight.upsertWeightLog.mockResolvedValue(undefined);
  plans.createGeneratedPlan.mockResolvedValue({ id: 'new' });
  plans.listPlans.mockResolvedValue([{ id: 'old', is_active: true, start_date: '2026-09-01', end_date: '2026-10-27', duration_weeks: 8 }]);
  plans.undoGeneratedPlan.mockResolvedValue(undefined);
  templates.generatePlan.mockResolvedValue([{ dia: 'Segunda' }]);
  invite.shareInvite.mockResolvedValue('shared');
});

describe('PerfilPage', () => {
  it('os resumos dos cartões refletem os dados do perfil', () => {
    render(<PerfilPage active />);
    expect(screen.getByTestId('summary-Dados pessoais').textContent).toBe('Ana');
    expect(screen.getByTestId('summary-Meu corpo').textContent).toMatch(/^70kg · 175cm · IMC /);
    expect(screen.getByTestId('summary-Metas e nutrição').textContent).toContain('treinos/sem');
  });

  it('os resumos mostram o que está salvo: digitar um peso (ainda não salvo) não muda nada', () => {
    const { rerender } = render(<PerfilPage active />);
    const summaries = () => ['Meu corpo', 'Metas e nutrição'].map(card => screen.getByTestId(`summary-${card}`).textContent);
    const before = summaries();
    type('peso', '850');
    expect(summaries()).toEqual(before);
    expect(screen.getByTestId('summary-Metas e nutrição').textContent).not.toContain('29,8');

    // Salvo (a conta devolve o peso novo), os resumos acompanham.
    auth.user = { ...USER, user_metadata: { ...USER.user_metadata, peso: 85 } };
    rerender(<PerfilPage active />);
    expect(screen.getByTestId('summary-Meu corpo').textContent).toMatch(/^85kg · 175cm/);
    expect(screen.getByTestId('summary-Metas e nutrição').textContent).not.toBe(before[1]);
  });

  it('usa o cache local quando o perfil na nuvem ainda não tem o dado', () => {
    auth.user = { id: 'u1', user_metadata: {} };
    localStorage.setItem('profile_nome', 'Bia');
    render(<PerfilPage active />);
    expect(screen.getByLabelText('nome').value).toBe('Bia');
  });

  describe('dados pessoais', () => {
    it('salva na conta e no cache local', async () => {
      render(<PerfilPage active />);
      type('nome', 'Carla');
      fireEvent.click(screen.getByText('salvar pessoais'));
      await waitFor(() => expect(mockToast).toHaveBeenCalledWith('✅ Dados pessoais salvos!'));
      expect(auth.updateProfile).toHaveBeenCalledWith({ nome: 'Carla', sobrenome: '', apelido: '' });
      expect(localStorage.getItem('profile_nome')).toBe('Carla');
    });

    it('tira espaços sobrando dos nomes', async () => {
      render(<PerfilPage active />);
      type('nome', '  Carla  ');
      fireEvent.click(screen.getByText('salvar pessoais'));
      await waitFor(() => expect(auth.updateProfile).toHaveBeenCalledWith({ nome: 'Carla', sobrenome: '', apelido: '' }));
      expect(localStorage.getItem('profile_nome')).toBe('Carla');
    });

    it('falha ao salvar: avisa e não grava o cache', async () => {
      auth.updateProfile.mockResolvedValue({ error: new Error('rede') });
      render(<PerfilPage active />);
      type('nome', 'Carla');
      fireEvent.click(screen.getByText('salvar pessoais'));
      await waitFor(() => expect(mockToast).toHaveBeenCalledWith('⚠️ Não foi possível salvar — tente novamente'));
      expect(localStorage.getItem('profile_nome')).toBeNull();
    });
  });

  describe('meu corpo', () => {
    it('salva o perfil e registra o peso de hoje', async () => {
      render(<PerfilPage active />);
      type('peso', '72.5');
      fireEvent.click(screen.getByText('salvar corpo'));
      await waitFor(() => expect(mockToast).toHaveBeenCalledWith('Perfil salvo!'));
      expect(auth.updateProfile).toHaveBeenCalledWith(expect.objectContaining({ peso: '72.5', altura: '175' }));
      expect(weight.upsertWeightLog).toHaveBeenCalledWith('u1', '2026-10-07', 72.5);
      expect(localStorage.getItem('profile_peso')).toBe('72.5');
    });

    it.each([
      ['peso', '', 'Informe um peso entre 30 e 300 kg.'],
      ['peso', '3', 'Informe um peso entre 30 e 300 kg.'],
      ['altura', '1.75', 'Informe a altura entre 100 e 250 cm.'],
    ])('%s "%s" não salva e marca o campo (peso vazio mandaria de volta ao onboarding)', (field, value, message) => {
      render(<PerfilPage active />);
      type(field, value);
      fireEvent.click(screen.getByText('salvar corpo'));
      expect(screen.getByTestId(`erro-${field}`).textContent).toBe(message);
      expect(mockToast).toHaveBeenCalledWith('⚠️ Corrija os campos marcados em Meu corpo.');
      expect(document.activeElement).toBe(screen.getByLabelText(field));
      expect(auth.updateProfile).not.toHaveBeenCalled();
      expect(weight.upsertWeightLog).not.toHaveBeenCalled();
    });

    it('peso e altura errados aparecem juntos; cada erro some ao mexer no campo', () => {
      render(<PerfilPage active />);
      type('peso', '850');
      type('altura', '1.75');
      fireEvent.click(screen.getByText('salvar corpo'));
      expect(screen.getByTestId('erro-peso')).toBeTruthy();
      expect(screen.getByTestId('erro-altura')).toBeTruthy();
      type('peso', '85');
      expect(screen.queryByTestId('erro-peso')).toBeNull();
      expect(screen.getByTestId('erro-altura')).toBeTruthy();
    });

    it('peso novo na mesma faixa de IMC não mexe no treino', async () => {
      render(<PerfilPage active />);
      type('peso', '72.5');
      fireEvent.click(screen.getByText('salvar corpo'));
      await waitFor(() => expect(mockToast).toHaveBeenCalledWith('Perfil salvo!'));
      expect(plans.createGeneratedPlan).not.toHaveBeenCalled();
    });

    it('peso novo que muda a faixa de IMC não troca o treino sozinho: convida, e aceitar gera sem outra confirmação', async () => {
      const confirm = vi.spyOn(window, 'confirm');
      render(<PerfilPage active />);
      type('peso', '80'); // 175cm: IMC 22,9 (normal) -> 26,1 (sobrepeso)
      fireEvent.click(screen.getByText('salvar corpo'));
      await waitFor(() => expect(mockToast).toHaveBeenCalledWith('Perfil salvo!'));
      expect(weight.upsertWeightLog).toHaveBeenCalledWith('u1', '2026-10-07', 80);
      expect(plans.createGeneratedPlan).not.toHaveBeenCalled();
      fireEvent.click(screen.getByText('aceitar convite'));
      await waitFor(() => expect(mockToast).toHaveBeenCalledWith('✅ Novo treino gerado e ativado!', 6000, expect.anything()));
      expect(confirm).not.toHaveBeenCalled();
      expect(templates.generatePlan).toHaveBeenCalledWith({ peso: 80, altura: 175, meta: 'massa', nivel: 'intermediario', local: 'academia', diasSemana: '', limitacoes: [] });
      expect(plans.createGeneratedPlan).toHaveBeenCalledWith('u1', expect.any(String), [{ dia: 'Segunda' }]);
      expect(workout.refreshPlan).toHaveBeenCalled();
      expect(screen.queryByTestId('convite-imc')).toBeNull();
    });

    it('"Agora não" fecha o convite sem mexer no treino', async () => {
      render(<PerfilPage active />);
      type('peso', '80');
      fireEvent.click(screen.getByText('salvar corpo'));
      await screen.findByTestId('convite-imc');
      fireEvent.click(screen.getByText('agora não'));
      expect(screen.queryByTestId('convite-imc')).toBeNull();
      expect(plans.createGeneratedPlan).not.toHaveBeenCalled();
    });

    it('peso na mesma faixa não mostra o convite', async () => {
      render(<PerfilPage active />);
      type('peso', '72.5');
      fireEvent.click(screen.getByText('salvar corpo'));
      await waitFor(() => expect(mockToast).toHaveBeenCalledWith('Perfil salvo!'));
      expect(screen.queryByTestId('convite-imc')).toBeNull();
    });

    it('plano do personal não recebe o convite mesmo mudando a faixa de IMC', async () => {
      workout.planByTrainer = true;
      render(<PerfilPage active />);
      type('peso', '80');
      fireEvent.click(screen.getByText('salvar corpo'));
      await waitFor(() => expect(mockToast).toHaveBeenCalledWith('Perfil salvo!'));
      expect(screen.queryByTestId('convite-imc')).toBeNull();
      expect(plans.createGeneratedPlan).not.toHaveBeenCalled();
    });

    it('falha ao gerar pelo convite: avisa e o convite volta', async () => {
      plans.createGeneratedPlan.mockRejectedValue(new Error('rpc'));
      render(<PerfilPage active />);
      type('peso', '80');
      fireEvent.click(screen.getByText('salvar corpo'));
      fireEvent.click(await screen.findByText('aceitar convite'));
      await waitFor(() => expect(mockToast).toHaveBeenCalledWith('⚠️ Erro ao gerar novo treino'));
      expect(localStorage.getItem('profile_peso')).toBe('80');
      expect(workout.refreshPlan).not.toHaveBeenCalled();
      expect(screen.getByTestId('convite-imc')).toBeTruthy();
    });

    it('falha ao registrar o peso: enfileira para sincronizar depois', async () => {
      weight.upsertWeightLog.mockRejectedValue(new Error('offline'));
      render(<PerfilPage active />);
      fireEvent.click(screen.getByText('salvar corpo'));
      await waitFor(() => expect(workout.markPending).toHaveBeenCalled());
      expect(JSON.parse(localStorage.getItem('pendingSyncQueue'))[0])
        .toMatchObject({ type: 'weight_log', payload: { userId: 'u1', date: '2026-10-07', peso: 70 } });
      expect(mockToast).toHaveBeenCalledWith('Perfil salvo!');
    });
  });

  describe('meu treino', () => {
    it('salva só meta, nível e local: peso digitado e não salvo não vai junto', async () => {
      render(<PerfilPage active />);
      expect(screen.getByTestId('summary-Meu treino').textContent).toBe('Ganho de massa · Intermediário · Academia');
      type('peso', '850');
      type('meta principal', 'forca');
      fireEvent.click(screen.getByText('salvar treino'));
      await waitFor(() => expect(mockToast).toHaveBeenCalledWith('✅ Treino salvo!'));
      expect(auth.updateProfile).toHaveBeenCalledWith({ meta: 'forca', nivel: 'intermediario', local: 'academia', diasSemana: '', limitacoes: [] });
      expect(localStorage.getItem('profile_meta')).toBe('forca');
      expect(localStorage.getItem('profile_peso')).toBeNull();
      expect(weight.upsertWeightLog).not.toHaveBeenCalled();
    });

    it('salvar as medidas não grava a meta escolhida e não salva', async () => {
      render(<PerfilPage active />);
      type('meta principal', 'forca');
      fireEvent.click(screen.getByText('salvar corpo'));
      await waitFor(() => expect(mockToast).toHaveBeenCalledWith('Perfil salvo!'));
      expect(auth.updateProfile).toHaveBeenCalledWith({ sexo: '', idade: '', peso: '70', altura: '175', pesoAlvo: '' });
      expect(localStorage.getItem('profile_meta')).toBeNull();
    });
  });

  describe('gerar novo treino', () => {
    it('sem peso e altura marca os dois campos antes', async () => {
      auth.user = { id: 'u1', user_metadata: {} };
      render(<PerfilPage active />);
      fireEvent.click(screen.getByText('gerar treino'));
      expect(mockToast).toHaveBeenCalledWith('⚠️ Corrija os campos marcados em Meu corpo.');
      expect(screen.getByTestId('erro-peso')).toBeTruthy();
      expect(screen.getByTestId('erro-altura')).toBeTruthy();
      expect(plans.createGeneratedPlan).not.toHaveBeenCalled();
    });

    it('peso fora da faixa não gera treino (antes bastava estar preenchido)', () => {
      const confirm = vi.spyOn(window, 'confirm');
      render(<PerfilPage active />);
      type('peso', '850');
      fireEvent.click(screen.getByText('gerar treino'));
      expect(screen.getByTestId('erro-peso').textContent).toBe('Informe um peso entre 30 e 300 kg.');
      expect(confirm).not.toHaveBeenCalled();
      expect(plans.createGeneratedPlan).not.toHaveBeenCalled();
    });

    it('gera na hora, sem confirmação, com aviso e Desfazer', async () => {
      const confirm = vi.spyOn(window, 'confirm');
      render(<PerfilPage active />);
      fireEvent.click(screen.getByText('gerar treino'));
      await waitFor(() => expect(mockToast).toHaveBeenCalledWith('✅ Novo treino gerado e ativado!', 6000, expect.objectContaining({ action: expect.objectContaining({ label: 'Desfazer' }) })));
      expect(confirm).not.toHaveBeenCalled();
      expect(templates.generatePlan).toHaveBeenCalledWith({ peso: 70, altura: 175, meta: 'massa', nivel: 'intermediario', local: 'academia', diasSemana: '', limitacoes: [] });
      expect(plans.createGeneratedPlan).toHaveBeenCalledWith('u1', expect.any(String), [{ dia: 'Segunda' }]);
      expect(workout.refreshPlan).toHaveBeenCalled();
    });

    it('Desfazer reativa o plano anterior com as datas dele, apaga o gerado e recarrega', async () => {
      render(<PerfilPage active />);
      fireEvent.click(screen.getByText('gerar treino'));
      await waitFor(() => expect(mockToast).toHaveBeenCalledWith('✅ Novo treino gerado e ativado!', 6000, expect.anything()));
      workout.refreshPlan.mockClear();
      await act(async () => { await mockToast.mock.calls.at(-1)[2].action.onClick(); });
      expect(plans.undoGeneratedPlan).toHaveBeenCalledWith('u1', expect.objectContaining({ id: 'old', end_date: '2026-10-27' }), 'new');
      expect(workout.refreshPlan).toHaveBeenCalled();
      expect(mockToast).toHaveBeenCalledWith('↩️ Treino anterior de volta');
    });

    it('falha ao desfazer avisa onde reativar o plano', async () => {
      plans.undoGeneratedPlan.mockRejectedValue(new Error('x'));
      render(<PerfilPage active />);
      fireEvent.click(screen.getByText('gerar treino'));
      await waitFor(() => expect(mockToast).toHaveBeenCalledWith('✅ Novo treino gerado e ativado!', 6000, expect.anything()));
      await act(async () => { await mockToast.mock.calls.at(-1)[2].action.onClick(); });
      expect(mockToast).toHaveBeenCalledWith('⚠️ Não foi possível desfazer. Reative o plano em "Editar treino".');
    });

    it('sem plano ativo anterior, avisa sem Desfazer', async () => {
      plans.listPlans.mockResolvedValue([]);
      render(<PerfilPage active />);
      fireEvent.click(screen.getByText('gerar treino'));
      await waitFor(() => expect(mockToast).toHaveBeenCalledWith('✅ Novo treino gerado e ativado!'));
    });

    it('plano do personal pede uma confirmação extra', () => {
      workout.planByTrainer = true;
      const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
      render(<PerfilPage active />);
      fireEvent.click(screen.getByText('gerar treino'));
      expect(confirm).toHaveBeenCalledTimes(1);
      expect(confirm.mock.calls[0][0]).toContain('montado pelo seu personal');
    });

    it('erro ao gerar avisa', async () => {
      vi.spyOn(window, 'confirm').mockReturnValue(true);
      plans.createGeneratedPlan.mockRejectedValue(new Error('rpc'));
      render(<PerfilPage active />);
      fireEvent.click(screen.getByText('gerar treino'));
      await waitFor(() => expect(mockToast).toHaveBeenCalledWith('⚠️ Erro ao gerar novo treino'));
      expect(workout.refreshPlan).not.toHaveBeenCalled();
    });
  });

  describe('metas', () => {
    it('salva a meta semanal e a de água', async () => {
      render(<PerfilPage active />);
      type('meta semanal', '4');
      fireEvent.click(screen.getByText('salvar meta semanal'));
      await waitFor(() => expect(mockToast).toHaveBeenCalledWith('📅 Meta semanal salva!'));
      expect(auth.updateProfile).toHaveBeenCalledWith({ weeklyGoal: '4' });
      expect(localStorage.getItem('profile_weeklyGoal')).toBe('4');

      type('meta de água', '3');
      fireEvent.click(screen.getByText('salvar meta de água'));
      await waitFor(() => expect(mockToast).toHaveBeenCalledWith('🎯 Meta de água salva!'));
      expect(auth.updateProfile).toHaveBeenCalledWith({ macroAgua: '3' });
    });
  });

  it('metas fora da faixa não salvam', () => {
    render(<PerfilPage active />);
    type('meta semanal', '9');
    fireEvent.click(screen.getByText('salvar meta semanal'));
    expect(mockToast).toHaveBeenCalledWith('⚠️ Escolha de 1 a 7 treinos por semana.');
    type('meta de água', '40');
    fireEvent.click(screen.getByText('salvar meta de água'));
    expect(mockToast).toHaveBeenCalledWith('⚠️ Meta de água entre 0,5 e 10 L.');
    expect(auth.updateProfile).not.toHaveBeenCalled();
  });

  describe('conta', () => {
    it('trocar e-mail confirma e limpa o campo; erro mostra a mensagem', async () => {
      render(<PerfilPage active />);
      type('novo e-mail', 'novo@exemplo.com');
      fireEvent.click(screen.getByText('trocar e-mail'));
      await waitFor(() => expect(mockToast).toHaveBeenCalledWith('✅ Confirme o e-mail enviado para a nova conta'));
      expect(auth.updateEmail).toHaveBeenCalledWith('novo@exemplo.com');
      expect(screen.getByLabelText('novo e-mail').value).toBe('');

      auth.updateEmail.mockResolvedValue({ error: 'E-mail já em uso.' });
      type('novo e-mail', 'outro@exemplo.com');
      fireEvent.click(screen.getByText('trocar e-mail'));
      await waitFor(() => expect(mockToast).toHaveBeenCalledWith('⚠️ E-mail já em uso.'));
    });

    it('campos vazios não chamam o servidor', () => {
      render(<PerfilPage active />);
      fireEvent.click(screen.getByText('trocar e-mail'));
      fireEvent.click(screen.getByText('trocar senha'));
      expect(auth.updateEmail).not.toHaveBeenCalled();
      expect(auth.updatePassword).not.toHaveBeenCalled();
    });

    it('trocar senha confirma; excluir conta com erro avisa', async () => {
      render(<PerfilPage active />);
      type('nova senha', 'segredo123');
      fireEvent.click(screen.getByText('trocar senha'));
      await waitFor(() => expect(mockToast).toHaveBeenCalledWith('✅ Senha atualizada'));
      expect(auth.updatePassword).toHaveBeenCalledWith('segredo123');

      auth.deleteAccount.mockResolvedValue({ error: 'Não foi possível excluir a conta agora.' });
      fireEvent.click(screen.getByText('excluir conta'));
      await waitFor(() => expect(mockToast).toHaveBeenCalledWith('⚠️ Não foi possível excluir a conta agora.'));
    });

  });

  describe('atalhos e chaves do painel admin', () => {
    it('convidar amigos copiado avisa; chaves desligadas escondem convite e feedback', async () => {
      invite.shareInvite.mockResolvedValue('copied');
      const { unmount } = render(<PerfilPage active />);
      expect(screen.getByTestId('feedback')).toBeTruthy();
      fireEvent.click(screen.getByText('Convidar amigos'));
      await waitFor(() => expect(mockToast).toHaveBeenCalledWith('🔗 Link copiado — cole na conversa com seus amigos'));
      unmount();

      appConfig.config = { flags: { convite_amigos: false, feedback: false } };
      render(<PerfilPage active />);
      expect(screen.queryByText('Convidar amigos')).toBeNull();
      expect(screen.queryByTestId('feedback')).toBeNull();
    });
  });
});

// Quem está no módulo de corrida vê um Perfil dedicado: sem os cartões de
// treino, nutrição e peso, e com os do esporte.
describe('PerfilPage no módulo de corrida', () => {
  const RUNNER = {
    id: 'u1', app_metadata: { beta_modules: ['corrida'] },
    user_metadata: { nome: 'Ana', peso: '70', altura: '175', esporte: 'corrida', runWeeklyKm: 20, runGoal: '10k', runNivel: 'intermediario', runStart: '2026-09-28' },
  };

  beforeEach(() => { auth.user = RUNNER; });

  it('troca os cartões de treino pelos de corrida', () => {
    render(<PerfilPage active />);
    expect(screen.getByTestId('summary-Metas').textContent).toBe('20 km por semana');
    expect(screen.getByTestId('card-Preferências de corrida')).toBeTruthy();
    expect(screen.getByText('Meu programa')).toBeTruthy();
    expect(screen.getByText('Tênis e zonas de privacidade')).toBeTruthy();
    expect(screen.queryByTestId('card-Metas e nutrição')).toBeNull();
    expect(screen.queryByTestId('card-Meu treino')).toBeNull();
    expect(screen.queryByText('Peso e fotos de progresso')).toBeNull();
    expect(screen.queryByText('Meu personal')).toBeNull();
    expect(screen.queryByText('Sou personal trainer')).toBeNull();
    expect(screen.queryByText('Treinador por voz')).toBeNull();
    expect(screen.queryByText('Ver tutorial')).toBeNull();
  });

  it('o corpo some com meta, nível, local e plano; o topo mostra as estatísticas da corrida', async () => {
    render(<PerfilPage active />);
    expect(document.querySelector('[data-show-training]').getAttribute('data-show-training')).toBe('false');
    expect(screen.getByTestId('notifications').getAttribute('data-running')).toBe('true');
    await waitFor(() => expect(JSON.parse(screen.getByTestId('header').getAttribute('data-run'))).toMatchObject({ week: '0,0/20', total: '0,0' }));
    expect(screen.getByText('Comunidade e ajuda')).toBeTruthy();
  });

  it('mudar de faixa de IMC não gera plano de musculação para quem corre', async () => {
    render(<PerfilPage active />);
    type('peso', '95');
    fireEvent.click(screen.getByText('salvar corpo'));
    await waitFor(() => expect(auth.updateProfile).toHaveBeenCalled());
    expect(templates.generatePlan).not.toHaveBeenCalled();
    expect(plans.createGeneratedPlan).not.toHaveBeenCalled();
  });

  it('salva a frequência cardíaca máxima e recusa valor fora de 120 a 230', async () => {
    render(<PerfilPage active />);
    const input = screen.getByLabelText('Frequência cardíaca máxima (bpm)');
    fireEvent.change(input, { target: { value: '188' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar metas' }));
    await waitFor(() => expect(auth.updateProfile).toHaveBeenCalledWith(expect.objectContaining({ hrMax: 188 })));
    auth.updateProfile.mockClear();
    fireEvent.change(input, { target: { value: '300' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar metas' }));
    expect(auth.updateProfile).not.toHaveBeenCalled();
    expect(mockToast).toHaveBeenCalledWith(expect.stringMatching(/120 a 230/));
  });

  it('salva e remove as metas de km (semana, mês e ano)', async () => {
    render(<PerfilPage active />);
    const input = screen.getByLabelText('Quilômetros por semana');
    expect(input.value).toBe('20');
    fireEvent.change(input, { target: { value: '35.5' } });
    fireEvent.change(screen.getByLabelText('Quilômetros por mês'), { target: { value: '120' } });
    fireEvent.change(screen.getByLabelText('Quilômetros por ano'), { target: { value: '1500' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar metas' }));
    await waitFor(() => expect(auth.updateProfile).toHaveBeenCalledWith({ runWeeklyKm: 35.5, runMonthlyKm: 120, runYearlyKm: 1500, runWeeklyMin: null, runWeeklyRuns: null, hrMax: null }));
    fireEvent.change(input, { target: { value: '' } });
    fireEvent.change(screen.getByLabelText('Quilômetros por mês'), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText('Quilômetros por ano'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar metas' }));
    await waitFor(() => expect(auth.updateProfile).toHaveBeenCalledWith({ runWeeklyKm: null, runMonthlyKm: null, runYearlyKm: null, runWeeklyMin: null, runWeeklyRuns: null, hrMax: null }));
    fireEvent.change(input, { target: { value: '500' } });
    auth.updateProfile.mockClear();
    fireEvent.click(screen.getByRole('button', { name: 'Salvar metas' }));
    expect(auth.updateProfile).not.toHaveBeenCalled();
    expect(mockToast).toHaveBeenCalledWith(expect.stringMatching(/1 a 300 km/));
    fireEvent.change(input, { target: { value: '' } });
    fireEvent.change(screen.getByLabelText('Quilômetros por mês'), { target: { value: '2000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar metas' }));
    expect(auth.updateProfile).not.toHaveBeenCalled();
    expect(mockToast).toHaveBeenCalledWith(expect.stringMatching(/1 a 1500 km por mês/));
  });

  it('as preferências de corrida ficam no aparelho', () => {
    localStorage.setItem('eafit_run_voice', 'off');
    render(<PerfilPage active />);
    const voice = screen.getByLabelText(/Voz a cada quilômetro/);
    expect(voice.checked).toBe(false);
    expect(screen.getByLabelText(/Pausa automática/).checked).toBe(true);
    fireEvent.click(voice);
    expect(localStorage.getItem('eafit_run_voice')).toBe('on');
    fireEvent.click(screen.getByLabelText(/Medir distância e percurso/));
    expect(localStorage.getItem('eafit_run_gps')).toBe('off');
  });

  it('o atalho do programa abre a aba Gravar', () => {
    render(<PerfilPage active />);
    fireEvent.click(screen.getByText('Meu programa'));
    expect(window.location.hash).toBe('#gravar');
  });
});
