// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor, act } from '@testing-library/react';

const h = vi.hoisted(() => ({
  fb: { sendFeedback: vi.fn(), fetchMyReplies: vi.fn() },
  tr: { fetchMyTrainer: vi.fn(), linkTrainer: vi.fn(), unlinkTrainer: vi.fn() },
  msgs: { fetchMyThread: vi.fn(), markMessagesRead: vi.fn(), sendReply: vi.fn() },
  photos: { fetchSharePhotos: vi.fn(), setSharePhotos: vi.fn() },
  goals: { fetchMyGoals: vi.fn() },
  food: { fetchShareNutrition: vi.fn(), setShareNutrition: vi.fn() },
  health: { fetchShareHealth: vi.fn(), setShareHealth: vi.fn() },
  notif: { supported: true, iosNotInstalled: false, sendNotification: vi.fn() },
}));

vi.mock('../lib/supabase', () => ({ db: {} }));
vi.mock('../lib/feedback', async orig => ({ ...(await orig()), ...h.fb }));
vi.mock('../lib/trainer', async orig => ({ ...(await orig()), ...h.tr }));
vi.mock('../lib/trainerMessages', async orig => ({ ...(await orig()), ...h.msgs }));
vi.mock('../lib/trainerPhotos', () => h.photos);
vi.mock('../lib/trainerInsights', () => h.goals);
vi.mock('../lib/trainerNutrition', () => h.food);
vi.mock('../lib/trainerHealth', () => h.health);
vi.mock('../lib/notifications', async orig => ({
  ...(await orig()),
  isNotificationSupported: () => h.notif.supported,
  isReminderSupported: () => h.notif.supported,
  isIosSafariNotInstalled: () => h.notif.iosNotInstalled,
  sendNotification: (...a) => h.notif.sendNotification(...a),
}));
vi.mock('./ChatThread', () => ({ default: () => <div data-testid="chat" /> }));
vi.mock('./MyAppointments', () => ({ default: () => <div data-testid="appointments" /> }));
vi.mock('./MyCharges', () => ({ default: () => <div data-testid="charges" /> }));
vi.mock('../data/treinoData', async orig => ({ ...(await orig()), todayDate: () => '2026-10-07' }));

import CollapsibleCard from './CollapsibleCard';
import ProfileAccountSection from './ProfileAccountSection';
import ProfileWorkoutPrefsSection from './ProfileWorkoutPrefsSection';
import ProfileBodySection from './ProfileBodySection';
import { WeeklyGoalSection, MacrosSection } from './ProfileGoalsSection';
import ProfileHeader from './ProfileHeader';
import ProfilePauseSection from './ProfilePauseSection';
import ProfilePersonalSection from './ProfilePersonalSection';
import ProfileFeedbackSection from './ProfileFeedbackSection';
import ProfileTrainerSection from './ProfileTrainerSection';
import { NotificationsSection, ExportSection } from './ProfilePreferencesSection';

beforeEach(() => {
  vi.clearAllMocks();
  h.notif.supported = true;
  h.notif.iosNotInstalled = false;
  h.fb.fetchMyReplies.mockResolvedValue([]);
  h.fb.sendFeedback.mockResolvedValue();
  h.tr.fetchMyTrainer.mockResolvedValue(null);
  h.tr.linkTrainer.mockResolvedValue();
  h.tr.unlinkTrainer.mockResolvedValue();
  h.msgs.markMessagesRead.mockResolvedValue();
  h.photos.fetchSharePhotos.mockResolvedValue(false);
  h.photos.setSharePhotos.mockResolvedValue();
  h.goals.fetchMyGoals.mockResolvedValue(null);
  h.food.fetchShareNutrition.mockResolvedValue(false);
  h.food.setShareNutrition.mockResolvedValue();
  h.health.fetchShareHealth.mockResolvedValue(null);
  h.health.setShareHealth.mockResolvedValue();
  h.notif.sendNotification.mockResolvedValue();
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('CollapsibleCard', () => {
  it('abre e fecha ao clicar no cabeçalho', () => {
    render(<CollapsibleCard icon="🔐" title="Título" summary="resumo"><p>corpo</p></CollapsibleCard>);
    const head = screen.getByRole('button', { name: /Título/ });
    expect(head.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByText('corpo')).toBeNull();
    fireEvent.click(head);
    expect(head.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByText('corpo')).toBeTruthy();
    fireEvent.click(head);
    expect(screen.queryByText('corpo')).toBeNull();
  });

  it('defaultOpen começa aberto e resumo é opcional', () => {
    render(<CollapsibleCard title="T" defaultOpen><p>corpo</p></CollapsibleCard>);
    expect(screen.getByText('corpo')).toBeTruthy();
    expect(document.querySelector('.collapse__summary')).toBeNull();
  });
});

describe('ProfileAccountSection', () => {
  const props = () => ({
    user: { email: 'a@x.com' },
    newEmail: '', setNewEmail: vi.fn(), onUpdateEmail: vi.fn(),
    newPassword: '', setNewPassword: vi.fn(), onUpdatePassword: vi.fn(),
    onLogout: vi.fn(), onDeleteAccount: vi.fn(),
  });

  it('mostra o e-mail no resumo e dispara atualizações', () => {
    const p = props();
    render(<ProfileAccountSection {...p} />);
    expect(screen.getByText('a@x.com')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /E-mail e senha/ }));
    fireEvent.change(screen.getByLabelText('Novo e-mail'), { target: { value: 'b@x.com' } });
    expect(p.setNewEmail).toHaveBeenCalledWith('b@x.com');
    fireEvent.change(screen.getByLabelText('Nova senha'), { target: { value: '123456' } });
    expect(p.setNewPassword).toHaveBeenCalledWith('123456');
    fireEvent.click(screen.getByText('Atualizar e-mail'));
    fireEvent.click(screen.getByText('Atualizar senha'));
    expect(p.onUpdateEmail).toHaveBeenCalled();
    expect(p.onUpdatePassword).toHaveBeenCalled();
  });

  it('não tem mais o botão sair (agora fica no menu da barra superior)', () => {
    render(<ProfileAccountSection {...props()} />);
    expect(screen.queryByText('Sair da conta')).toBeNull();
  });

  it('exclusão exige digitar EXCLUIR (sem diferenciar maiúsculas)', () => {
    const p = props();
    render(<ProfileAccountSection {...p} />);
    fireEvent.click(screen.getByText('Excluir minha conta'));
    const confirm = screen.getByText('Excluir permanentemente');
    expect(confirm.disabled).toBe(true);
    const input = screen.getByPlaceholderText('EXCLUIR');
    fireEvent.change(input, { target: { value: 'errado' } });
    expect(confirm.disabled).toBe(true);
    fireEvent.change(input, { target: { value: ' excluir ' } });
    expect(confirm.disabled).toBe(false);
    fireEvent.click(confirm);
    expect(p.onDeleteAccount).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Excluir minha conta')).toBeTruthy();
  });

  it('ao excluir, oferece pausar por 30 ou 60 dias e fecha a confirmação', () => {
    const onPause = vi.fn();
    render(<ProfileAccountSection {...props()} onPause={onPause} />);
    fireEvent.click(screen.getByText('Excluir minha conta'));
    expect(screen.getByText(/Só precisa de um tempo/)).toBeTruthy();
    fireEvent.click(screen.getByText('Pausar 60 dias'));
    expect(onPause).toHaveBeenCalledWith(60);
    expect(screen.getByText('Excluir minha conta')).toBeTruthy();
  });

  it('cancelar a exclusão limpa o campo e volta ao link', () => {
    const p = props();
    render(<ProfileAccountSection {...p} />);
    fireEvent.click(screen.getByText('Excluir minha conta'));
    fireEvent.change(screen.getByPlaceholderText('EXCLUIR'), { target: { value: 'EXC' } });
    fireEvent.click(screen.getByText('Cancelar'));
    expect(p.onDeleteAccount).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('Excluir minha conta'));
    expect(screen.getByPlaceholderText('EXCLUIR').value).toBe('');
  });

  it('mostra a versão do app', () => {
    render(<ProfileAccountSection {...props()} />);
    expect(document.querySelector('.app-version').textContent).toMatch(/^EAFIT v\d+\.\d+\.\d+/);
  });
});

describe('ProfileBodySection', () => {
  const base = () => ({
    sexo: 'M', setSexo: vi.fn(), idade: '30', setIdade: vi.fn(), peso: '80', setPeso: vi.fn(),
    altura: '180', setAltura: vi.fn(),
    pesoAlvo: '', setPesoAlvo: vi.fn(), progress: null, imc: null, onSave: vi.fn(),
    regenerating: false,
  });

  it('só tem medidas: meta, nível, local e gerar treino ficam no "Meu treino"', () => {
    render(<ProfileBodySection {...base()} />);
    expect(screen.getByLabelText('Peso (kg)')).toBeTruthy();
    expect(screen.getByLabelText('Altura (cm)')).toBeTruthy();
    expect(screen.getByText('Salvar medidas')).toBeTruthy();
    expect(screen.queryByLabelText('Meta principal')).toBeNull();
    expect(screen.queryByLabelText('Nível de experiência')).toBeNull();
    expect(screen.queryByLabelText('Onde você treina')).toBeNull();
    expect(screen.queryByText(/Gerar novo treino/)).toBeNull();
  });

  it('mostra cada erro junto do seu campo e avisa quando o campo muda', () => {
    const onFieldChange = vi.fn();
    render(<ProfileBodySection {...base()} errors={{ peso: 'Informe um peso entre 30 e 300 kg.', pesoAlvo: 'Informe um peso alvo entre 30 e 300 kg.' }} onFieldChange={onFieldChange} />);
    const peso = screen.getByLabelText('Peso (kg)');
    expect(peso.getAttribute('aria-invalid')).toBe('true');
    expect(document.getElementById(peso.getAttribute('aria-describedby')).textContent).toBe('Informe um peso entre 30 e 300 kg.');
    expect(screen.getByLabelText('Peso alvo (kg)').getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByLabelText('Altura (cm)').getAttribute('aria-invalid')).toBeNull();
    fireEvent.change(peso, { target: { value: '81' } });
    expect(onFieldChange).toHaveBeenCalledWith('peso');
  });

  it('propaga alterações de cada campo', () => {
    const p = base();
    render(<ProfileBodySection {...p} />);
    fireEvent.change(screen.getByLabelText('Sexo biológico'), { target: { value: 'F' } });
    fireEvent.change(screen.getByLabelText('Idade'), { target: { value: '31' } });
    fireEvent.change(screen.getByLabelText('Peso (kg)'), { target: { value: '81' } });
    fireEvent.change(screen.getByLabelText('Altura (cm)'), { target: { value: '181' } });
    fireEvent.change(screen.getByLabelText('Peso alvo (kg)'), { target: { value: '75' } });
    expect(p.setSexo).toHaveBeenCalledWith('F');
    expect(p.setIdade).toHaveBeenCalledWith('31');
    expect(p.setPeso).toHaveBeenCalledWith('81');
    expect(p.setAltura).toHaveBeenCalledWith('181');
    expect(p.setPesoAlvo).toHaveBeenCalledWith('75');
  });

  it('salva as medidas', () => {
    const p = base();
    render(<ProfileBodySection {...p} />);
    fireEvent.click(screen.getByText('Salvar medidas'));
    expect(p.onSave).toHaveBeenCalled();
  });

  it('convite de IMC: diz a faixa nova, oferece gerar ou deixar para depois', () => {
    const p = { ...base(), onAcceptImcInvite: vi.fn(), onDismissImcInvite: vi.fn() };
    render(<ProfileBodySection {...p} imcInvite imc={{ value: '26.1', cls: 'Sobrepeso' }} />);
    expect(screen.getByRole('status').textContent).toMatch(/^Seu IMC mudou de faixa \(Sobrepeso\)\./);
    fireEvent.click(screen.getByText('Gerar treino novo'));
    fireEvent.click(screen.getByText('Agora não'));
    expect(p.onAcceptImcInvite).toHaveBeenCalled();
    expect(p.onDismissImcInvite).toHaveBeenCalled();
  });

  it('mostra IMC com vírgula e barra de progresso só quando não concluída', () => {
    const p = base();
    const { rerender } = render(<ProfileBodySection {...p} imc={{ value: '24.7', cls: 'Normal' }} progress={{ msg: '50% da meta', pct: 50, done: false }} />);
    expect(screen.getByText('24,7')).toBeTruthy();
    expect(screen.getByText('Normal')).toBeTruthy();
    expect(screen.getByText('50% da meta')).toBeTruthy();
    expect(document.querySelector('.progress-card__fill').style.width).toBe('50%');
    rerender(<ProfileBodySection {...p} progress={{ msg: 'Meta atingida!', pct: 100, done: true }} />);
    expect(document.querySelector('.progress-card__fill')).toBeNull();
  });
});

describe('ProfileWorkoutPrefsSection', () => {
  const base = () => ({
    meta: 'massa', setMeta: vi.fn(), nivel: 'iniciante', setNivel: vi.fn(), local: 'academia', setLocal: vi.fn(),
    onSave: vi.fn(), regenerating: false, onRegeneratePlan: vi.fn(),
  });

  it('propaga as escolhas', () => {
    const p = base();
    render(<ProfileWorkoutPrefsSection {...p} />);
    fireEvent.change(screen.getByLabelText('Meta principal'), { target: { value: 'forca' } });
    fireEvent.change(screen.getByLabelText('Nível de experiência'), { target: { value: 'avancado' } });
    fireEvent.change(screen.getByLabelText('Onde você treina'), { target: { value: 'casa' } });
    expect(p.setMeta).toHaveBeenCalledWith('forca');
    expect(p.setNivel).toHaveBeenCalledWith('avancado');
    expect(p.setLocal).toHaveBeenCalledWith('casa');
  });

  it('salva e gera novo treino; desabilita enquanto gera', () => {
    const p = base();
    const { rerender } = render(<ProfileWorkoutPrefsSection {...p} />);
    fireEvent.click(screen.getByText('Salvar treino'));
    fireEvent.click(screen.getByText('Gerar novo treino'));
    expect(p.onSave).toHaveBeenCalled();
    expect(p.onRegeneratePlan).toHaveBeenCalled();
    rerender(<ProfileWorkoutPrefsSection {...p} regenerating />);
    expect(screen.getByText('Gerando novo treino…').disabled).toBe(true);
  });
});

describe('ProfileGoalsSection', () => {
  it('meta semanal', () => {
    const setWeeklyGoal = vi.fn();
    const onSave = vi.fn();
    render(<WeeklyGoalSection weeklyGoal="4" setWeeklyGoal={setWeeklyGoal} onSave={onSave} />);
    fireEvent.change(screen.getByLabelText('Treinos por semana'), { target: { value: '5' } });
    expect(setWeeklyGoal).toHaveBeenCalledWith('5');
    fireEvent.click(screen.getByText('Salvar meta semanal'));
    expect(onSave).toHaveBeenCalled();
  });

  it('meta de água usa a sugestão com vírgula no texto e no placeholder', () => {
    const setMacroAgua = vi.fn();
    const onSave = vi.fn();
    render(<MacrosSection macroAgua="" setMacroAgua={setMacroAgua} onSave={onSave} suggestedGoal={2.8} />);
    expect(screen.getByLabelText('Meta de água (L)').getAttribute('placeholder')).toBe('2.8');
    expect(screen.getByText(/usar 2,8 L/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Meta de água (L)'), { target: { value: '3' } });
    expect(setMacroAgua).toHaveBeenCalledWith('3');
    fireEvent.click(screen.getByText('Salvar meta de água'));
    expect(onSave).toHaveBeenCalled();
  });
});

describe('ProfileHeader', () => {
  it('mostra as estatísticas e a meta semanal', () => {
    render(<ProfileHeader stats={{ week: 3, streak: 5, total: 40 }} weeklyGoalNum={4} />);
    expect(screen.getByText('3/4')).toBeTruthy();
    expect(screen.getByText('5')).toBeTruthy();
    expect(screen.getByText('40')).toBeTruthy();
  });

  it('no módulo de corrida mostra km da semana, semanas seguidas e km no total', () => {
    render(<ProfileHeader stats={{ week: 3, streak: 5, total: 40 }} weeklyGoalNum={4} runStats={{ week: '12,3/20', streak: '3 sem', total: '85,2' }} />);
    expect(screen.getByText('12,3/20')).toBeTruthy();
    expect(screen.getByText('km esta semana')).toBeTruthy();
    expect(screen.getByText('3 sem')).toBeTruthy();
    expect(screen.getByText('85,2')).toBeTruthy();
    expect(screen.getByText('km no total')).toBeTruthy();
    expect(screen.queryByText('Total treinos')).toBeNull();
    expect(screen.queryByText('3/4')).toBeNull();
  });

  it('semana ainda não numérica aparece sem a meta', () => {
    render(<ProfileHeader stats={{ week: '–', streak: 0, total: 0 }} weeklyGoalNum={4} />);
    expect(screen.getByText('–', { selector: '.stat-card__value' })).toBeTruthy();
  });
});

describe('ProfileHeader: avatar', () => {
  const stats = { week: 1, streak: 2, total: 3 };

  it('com onAvatarChange o avatar troca a foto; sem ele fica só de exibição', () => {
    const onAvatarChange = vi.fn();
    const { unmount } = render(<ProfileHeader stats={stats} weeklyGoalNum={4} name="Ana" onAvatarChange={onAvatarChange} />);
    fireEvent.change(document.querySelector('input[type="file"]'), { target: { files: [new File(['x'], 'a.png', { type: 'image/png' })] } });
    expect(onAvatarChange).toHaveBeenCalled();
    unmount();
    render(<ProfileHeader stats={stats} weeklyGoalNum={4} name="Ana" />);
    expect(document.querySelector('input[type="file"]')).toBeNull();
  });

  it('bloqueia a troca durante o envio', () => {
    render(<ProfileHeader stats={stats} weeklyGoalNum={4} name="Ana" onAvatarChange={vi.fn()} uploadingAvatar />);
    expect(document.querySelector('input[type="file"]').disabled).toBe(true);
  });
});

describe('ProfilePauseSection', () => {
  it('inicia uma pausa e avisa', async () => {
    const updateProfile = vi.fn().mockResolvedValue({});
    const toast = vi.fn();
    render(<ProfilePauseSection user={{ user_metadata: {} }} updateProfile={updateProfile} toast={toast} />);
    fireEvent.click(screen.getByText('Pausar 7 dias'));
    await waitFor(() => expect(toast).toHaveBeenCalledWith('⏸ Pausa ativada por 7 dias'));
    expect(updateProfile.mock.calls[0][0]).toMatchObject({ pausedUntil: '2026-10-13' });
    expect(screen.queryByText('▶️ Retomar agora')).toBeNull();
  });

  it('com pausa ativa, mostra o fim, estende e retoma', async () => {
    const updateProfile = vi.fn().mockResolvedValue({});
    const toast = vi.fn();
    const user = { user_metadata: { pausedUntil: '2026-10-10', pauses: [{ from: '2026-10-05', to: '2026-10-10' }] } };
    render(<ProfilePauseSection user={user} updateProfile={updateProfile} toast={toast} />);
    expect(screen.getByRole('status').textContent).toContain('10/10');
    fireEvent.click(screen.getByText('Pausar mais 14 dias'));
    await waitFor(() => expect(updateProfile).toHaveBeenCalledTimes(1));
    expect(updateProfile.mock.calls[0][0].pausedUntil).toBe('2026-10-20');
    fireEvent.click(screen.getByText('▶️ Retomar agora'));
    await waitFor(() => expect(toast).toHaveBeenCalledWith('▶️ Pausa encerrada. Bom treino!'));
    expect(updateProfile.mock.calls[1][0]).toMatchObject({ pausedUntil: null });
  });

  it('mostra o erro do updateProfile no toast', async () => {
    const toast = vi.fn();
    render(<ProfilePauseSection user={{ user_metadata: {} }} updateProfile={vi.fn().mockResolvedValue({ error: { message: 'falhou' } })} toast={toast} />);
    fireEvent.click(screen.getByText('Pausar 30 dias'));
    await waitFor(() => expect(toast).toHaveBeenCalledWith('❌ Não foi possível salvar. Tente de novo.'));
  });
});

describe('ProfilePersonalSection', () => {
  it('propaga nome, sobrenome e apelido e salva', () => {
    const p = { nome: '', setNome: vi.fn(), sobrenome: '', setSobrenome: vi.fn(), apelido: '', setApelido: vi.fn(), onSave: vi.fn() };
    render(<ProfilePersonalSection {...p} />);
    fireEvent.change(screen.getByLabelText('Nome'), { target: { value: 'Ana' } });
    fireEvent.change(screen.getByLabelText('Sobrenome'), { target: { value: 'Souza' } });
    fireEvent.change(screen.getByLabelText('Apelido'), { target: { value: 'Aninha' } });
    fireEvent.click(screen.getByText('Salvar dados pessoais'));
    expect(p.setNome).toHaveBeenCalledWith('Ana');
    expect(p.setSobrenome).toHaveBeenCalledWith('Souza');
    expect(p.setApelido).toHaveBeenCalledWith('Aninha');
    expect(p.onSave).toHaveBeenCalled();
  });
});

describe('ProfileFeedbackSection', () => {
  const toast = vi.fn();

  it('envia feedback válido, limpa o texto e agradece', async () => {
    render(<ProfileFeedbackSection userId="u1" toast={toast} />);
    const send = screen.getByText('Enviar feedback');
    expect(send.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Tipo'), { target: { value: 'elogio' } });
    fireEvent.change(screen.getByLabelText('Mensagem'), { target: { value: '  Muito bom o app  ' } });
    expect(screen.getByText('19/1000')).toBeTruthy();
    fireEvent.click(send);
    await waitFor(() => expect(h.fb.sendFeedback).toHaveBeenCalledWith('u1', 'elogio', 'Muito bom o app'));
    expect(toast).toHaveBeenCalledWith('✅ Obrigado! Recebemos seu feedback.');
    expect(screen.getByLabelText('Mensagem').value).toBe('');
  });

  it('rejeita mensagem curta sem enviar', () => {
    render(<ProfileFeedbackSection userId="u1" toast={toast} />);
    fireEvent.change(screen.getByLabelText('Mensagem'), { target: { value: 'oi' } });
    fireEvent.click(screen.getByText('Enviar feedback'));
    expect(screen.getByRole('alert').textContent).toMatch(/Escreva um pouco mais/);
    expect(h.fb.sendFeedback).not.toHaveBeenCalled();
  });

  it('mostra erro amigável do limite diário e mantém o texto', async () => {
    h.fb.sendFeedback.mockRejectedValue(new Error('new row violates row-level security'));
    render(<ProfileFeedbackSection userId="u1" toast={toast} />);
    fireEvent.change(screen.getByLabelText('Mensagem'), { target: { value: 'Mensagem longa o bastante' } });
    fireEvent.click(screen.getByText('Enviar feedback'));
    expect((await screen.findByRole('alert')).textContent).toMatch(/vários feedbacks hoje/);
    expect(screen.getByLabelText('Mensagem').value).toBe('Mensagem longa o bastante');
  });

  it('lista as respostas da equipe', async () => {
    h.fb.fetchMyReplies.mockResolvedValue([{ id: 'r1', message: 'Bug no treino', admin_reply: 'Corrigido!' }]);
    render(<ProfileFeedbackSection userId="u1" toast={toast} />);
    expect(await screen.findByText('💬 Corrigido!')).toBeTruthy();
    expect(screen.getByText('Você: Bug no treino')).toBeTruthy();
  });
});

describe('ProfileTrainerSection', () => {
  const toast = vi.fn();

  it('mostra carregando e depois o formulário sem personal', async () => {
    render(<ProfileTrainerSection toast={toast} />);
    expect(screen.getByText('Carregando…')).toBeTruthy();
    expect(await screen.findByLabelText('Código do personal')).toBeTruthy();
  });

  it('só habilita vincular com código e autorização', async () => {
    render(<ProfileTrainerSection toast={toast} />);
    const btn = await screen.findByText('Vincular ao personal');
    expect(btn.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Código do personal'), { target: { value: 'p1a2b3' } });
    expect(btn.disabled).toBe(true);
    fireEvent.click(screen.getByRole('checkbox', { name: /Autorizando/ }));
    expect(btn.disabled).toBe(false);
  });

  it('saúde é autorização à parte: desmarcada, e não libera o vínculo sozinha', async () => {
    h.tr.fetchMyTrainer.mockResolvedValueOnce(null).mockResolvedValueOnce({ name: 'Carlos' });
    render(<ProfileTrainerSection toast={toast} />);
    const health = await screen.findByRole('checkbox', { name: /dados de saúde/ });
    expect(health.checked).toBe(false);
    fireEvent.change(screen.getByLabelText('Código do personal'), { target: { value: 'p1a2b3' } });
    fireEvent.click(health);
    expect(screen.getByText('Vincular ao personal').disabled).toBe(true);
    fireEvent.click(screen.getByRole('checkbox', { name: /Autorizando/ }));
    fireEvent.click(screen.getByText('Vincular ao personal'));
    await waitFor(() => expect(h.health.setShareHealth).toHaveBeenCalledWith(true));
  });

  it('código curto demais mostra erro', async () => {
    render(<ProfileTrainerSection toast={toast} />);
    await screen.findByLabelText('Código do personal');
    fireEvent.change(screen.getByLabelText('Código do personal'), { target: { value: 'ab' } });
    fireEvent.click(screen.getByRole('checkbox', { name: /Autorizando/ }));
    fireEvent.click(screen.getByText('Vincular ao personal'));
    expect(screen.getByRole('alert').textContent).toBe('Digite o código do seu personal.');
    expect(h.tr.linkTrainer).not.toHaveBeenCalled();
  });

  it('vincula com o código normalizado e passa a mostrar o personal', async () => {
    h.tr.fetchMyTrainer.mockResolvedValueOnce(null).mockResolvedValueOnce({ name: 'Carlos' });
    const onChange = vi.fn();
    render(<ProfileTrainerSection toast={toast} onChange={onChange} />);
    await screen.findByLabelText('Código do personal');
    fireEvent.change(screen.getByLabelText('Código do personal'), { target: { value: ' p1a2b3 ' } });
    fireEvent.click(screen.getByRole('checkbox', { name: /Autorizando/ }));
    fireEvent.click(screen.getByText('Vincular ao personal'));
    await waitFor(() => expect(h.tr.linkTrainer).toHaveBeenCalledWith('P1A2B3'));
    expect(await screen.findByText('Carlos')).toBeTruthy();
    expect(toast).toHaveBeenCalledWith('🤝 Vinculado ao seu personal');
    expect(onChange).toHaveBeenLastCalledWith({ name: 'Carlos' });
  });

  it('mostra erro amigável quando o código não existe', async () => {
    h.tr.linkTrainer.mockRejectedValue(new Error('invalid_code'));
    render(<ProfileTrainerSection toast={toast} />);
    await screen.findByLabelText('Código do personal');
    fireEvent.change(screen.getByLabelText('Código do personal'), { target: { value: 'ZZZZZZ' } });
    fireEvent.click(screen.getByRole('checkbox', { name: /Autorizando/ }));
    fireEvent.click(screen.getByText('Vincular ao personal'));
    expect(await screen.findByRole('alert')).toBeTruthy();
  });

  it('aluno vinculado: mostra metas, chat, e marca recados como lidos', async () => {
    h.tr.fetchMyTrainer.mockResolvedValue({ name: 'Carlos' });
    h.goals.fetchMyGoals.mockResolvedValue({ weekly: 4, weight: 72.5, note: 'Foco em pernas' });
    render(<ProfileTrainerSection toast={toast} />);
    expect(await screen.findByText('Carlos')).toBeTruthy();
    expect(await screen.findByText('4 treinos por semana · peso alvo 72,5 kg')).toBeTruthy();
    expect(screen.getByText('Foco em pernas')).toBeTruthy();
    expect(screen.getByTestId('chat')).toBeTruthy();
    expect(screen.getByTestId('appointments')).toBeTruthy();
    expect(h.msgs.markMessagesRead).toHaveBeenCalled();
  });

  it('compartilhar fotos persiste e desfaz se falhar', async () => {
    h.tr.fetchMyTrainer.mockResolvedValue({ name: 'Carlos' });
    render(<ProfileTrainerSection toast={toast} />);
    const box = await screen.findByRole('checkbox', { name: /fotos de evolução/ });
    fireEvent.click(box);
    await waitFor(() => expect(h.photos.setSharePhotos).toHaveBeenCalledWith(true));
    expect(toast).toHaveBeenCalledWith('📸 Fotos compartilhadas com seu personal');
    h.photos.setSharePhotos.mockRejectedValue(new Error('x'));
    fireEvent.click(screen.getByRole('checkbox', { name: /fotos de evolução/ }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith('❌ Não foi possível salvar'));
    expect(screen.getByRole('checkbox', { name: /fotos de evolução/ }).checked).toBe(true);
  });

  it('compartilhar alimentação: desligada por padrão, persiste e desfaz se falhar', async () => {
    h.tr.fetchMyTrainer.mockResolvedValue({ name: 'Carlos' });
    render(<ProfileTrainerSection toast={toast} />);
    const box = await screen.findByRole('checkbox', { name: /minha alimentação/ });
    expect(box.checked).toBe(false);
    fireEvent.click(box);
    await waitFor(() => expect(h.food.setShareNutrition).toHaveBeenCalledWith(true));
    expect(toast).toHaveBeenCalledWith('🍽️ Alimentação compartilhada com seu personal');
    h.food.setShareNutrition.mockRejectedValue(new Error('x'));
    fireEvent.click(screen.getByRole('checkbox', { name: /minha alimentação/ }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith('❌ Não foi possível salvar'));
    expect(screen.getByRole('checkbox', { name: /minha alimentação/ }).checked).toBe(true);
  });

  it('compartilhar fotos: leitura do servidor que chega depois do toque não desfaz a escolha', async () => {
    h.tr.fetchMyTrainer.mockResolvedValue({ name: 'Carlos' });
    let resolveShare;
    h.photos.fetchSharePhotos.mockReturnValue(new Promise(r => { resolveShare = r; }));
    h.photos.setSharePhotos.mockResolvedValue();
    render(<ProfileTrainerSection toast={toast} />);
    fireEvent.click(await screen.findByRole('checkbox', { name: /fotos de evolução/ }));
    await waitFor(() => expect(h.photos.setSharePhotos).toHaveBeenCalledWith(true));
    await act(async () => { resolveShare(false); });
    expect(screen.getByRole('checkbox', { name: /fotos de evolução/ }).checked).toBe(true);
  });

  it('encerrar vínculo some na hora, sem confirmação, e só encerra no servidor em 6s', async () => {
    h.tr.fetchMyTrainer.mockResolvedValue({ name: 'Carlos' });
    const confirm = vi.spyOn(window, 'confirm');
    const onChange = vi.fn();
    render(<ProfileTrainerSection toast={toast} onChange={onChange} />);
    const btn = await screen.findByText('Encerrar vínculo');
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      fireEvent.click(btn);
      expect(confirm).not.toHaveBeenCalled();
      expect(onChange).toHaveBeenLastCalledWith(null);
      expect(toast).toHaveBeenCalledWith('Vínculo encerrado', 6000, expect.objectContaining({ action: expect.objectContaining({ label: 'Desfazer' }) }));
      expect(await screen.findByLabelText('Código do personal')).toBeTruthy();
      expect(h.tr.unlinkTrainer).not.toHaveBeenCalled();
      await act(async () => { await vi.advanceTimersByTimeAsync(6100); });
      expect(h.tr.unlinkTrainer).toHaveBeenCalledTimes(1);
    } finally { vi.useRealTimers(); }
  });

  it('Desfazer devolve o personal e o vínculo nunca é encerrado', async () => {
    h.tr.fetchMyTrainer.mockResolvedValue({ name: 'Carlos' });
    const onChange = vi.fn();
    render(<ProfileTrainerSection toast={toast} onChange={onChange} />);
    const btn = await screen.findByText('Encerrar vínculo');
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      fireEvent.click(btn);
      act(() => { toast.mock.calls.at(-1)[2].action.onClick(); });
      expect(await screen.findByText('Encerrar vínculo')).toBeTruthy();
      expect(onChange).toHaveBeenLastCalledWith({ name: 'Carlos' });
      await act(async () => { await vi.advanceTimersByTimeAsync(7000); });
      expect(h.tr.unlinkTrainer).not.toHaveBeenCalled();
    } finally { vi.useRealTimers(); }
  });

  it('falha ao encerrar avisa e o personal volta', async () => {
    h.tr.fetchMyTrainer.mockResolvedValue({ name: 'Carlos' });
    h.tr.unlinkTrainer.mockRejectedValue(new Error('x'));
    render(<ProfileTrainerSection toast={toast} />);
    const btn = await screen.findByText('Encerrar vínculo');
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      fireEvent.click(btn);
      await act(async () => { await vi.advanceTimersByTimeAsync(6100); });
      expect(toast).toHaveBeenCalledWith('❌ Não foi possível encerrar agora');
    } finally { vi.useRealTimers(); }
    expect(await screen.findByText('Encerrar vínculo')).toBeTruthy();
  });

  it('falha ao buscar personal cai no formulário', async () => {
    h.tr.fetchMyTrainer.mockRejectedValue(new Error('offline'));
    render(<ProfileTrainerSection toast={toast} />);
    expect(await screen.findByLabelText('Código do personal')).toBeTruthy();
  });
});

describe('ProfilePreferencesSection', () => {
  const user = (md = {}) => ({ user_metadata: md });

  it('NotificationsSection: horário de treino salva e avisa', async () => {
    const updateProfile = vi.fn().mockResolvedValue({});
    const toast = vi.fn();
    render(<NotificationsSection user={user()} updateProfile={updateProfile} toast={toast} remindersEnabled toggleReminders={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('Horário em que costumo treinar'), { target: { value: '7' } });
    await waitFor(() => expect(toast).toHaveBeenCalledWith('⏰ Horário salvo'));
    expect(updateProfile).toHaveBeenCalledWith({ trainingHour: 7 });
    fireEvent.change(screen.getByLabelText('Horário em que costumo treinar'), { target: { value: '' } });
    await waitFor(() => expect(updateProfile).toHaveBeenLastCalledWith({ trainingHour: null }));
  });

  it('NotificationsSection: "Notificar tudo" não tem checkbox por aviso e mostra sono e respiração', () => {
    render(<NotificationsSection user={user()} updateProfile={vi.fn()} toast={vi.fn()} remindersEnabled toggleReminders={vi.fn()} />);
    expect(screen.getByRole('radio', { name: /Notificar tudo/ }).getAttribute('aria-checked')).toBe('true');
    expect(screen.queryByLabelText('Recordes e conquistas')).toBeNull();
    expect(screen.queryByLabelText(/durante o treino/)).toBeNull();
    expect(screen.getAllByRole('checkbox')).toHaveLength(1); // só o e-mail
    expect(screen.getByLabelText('😴 Hora de dormir')).toBeTruthy();
    expect(screen.getByLabelText('🧘 Lembrete de respiração')).toBeTruthy();
  });

  it('NotificationsSection: sono e respiração salvam ao escolher a hora, na conta e no aparelho', async () => {
    localStorage.removeItem('sleep_prefs');
    localStorage.removeItem('breath_prefs');
    const updateProfile = vi.fn().mockResolvedValue({});
    const toast = vi.fn();
    render(<NotificationsSection user={user({ sleepBedAt: '23:30' })} updateProfile={updateProfile} toast={toast} remindersEnabled toggleReminders={vi.fn()} />);
    expect(screen.getByLabelText('😴 Hora de dormir').value).toBe('23:30');
    expect(screen.getByText(/chega às 23:00/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText('😴 Hora de dormir'), { target: { value: '22:00' } });
    await waitFor(() => expect(updateProfile).toHaveBeenCalledWith({ sleepBedAt: '22:00' }));
    expect(JSON.parse(localStorage.getItem('sleep_prefs')).bedAt).toBe('22:00');
    await waitFor(() => expect(toast).toHaveBeenCalledWith('😴 Hora de dormir salva'));
    fireEvent.change(screen.getByLabelText('🧘 Lembrete de respiração'), { target: { value: '07:15' } });
    await waitFor(() => expect(updateProfile).toHaveBeenCalledWith({ breathAt: '07:15' }));
    expect(JSON.parse(localStorage.getItem('breath_prefs')).remindAt).toBe('07:15');
  });

  it('NotificationsSection: escolher o nível grava na conta, limpa as chaves antigas e liga/desliga o aparelho', async () => {
    const updateProfile = vi.fn().mockResolvedValue({});
    const toggleReminders = vi.fn();
    const { rerender } = render(<NotificationsSection user={user({ notifyRecords: false })} updateProfile={updateProfile} toast={vi.fn()} remindersEnabled toggleReminders={toggleReminders} />);
    fireEvent.click(screen.getByRole('radio', { name: /Notificação básica/ }));
    await waitFor(() => expect(updateProfile).toHaveBeenCalledWith({ notifyLevel: 'basic', notifyRecords: null }));
    expect(toggleReminders).not.toHaveBeenCalled();
    rerender(<NotificationsSection user={user({ notifyLevel: 'basic' })} updateProfile={updateProfile} toast={vi.fn()} remindersEnabled toggleReminders={toggleReminders} />);
    expect(screen.queryByLabelText('😴 Hora de dormir')).toBeNull();
    fireEvent.click(screen.getByRole('radio', { name: /Nenhuma/ }));
    await waitFor(() => expect(updateProfile).toHaveBeenLastCalledWith({ notifyLevel: 'none' }));
    await waitFor(() => expect(toggleReminders).toHaveBeenCalledTimes(1));
    rerender(<NotificationsSection user={user({ notifyLevel: 'none' })} updateProfile={updateProfile} toast={vi.fn()} remindersEnabled={false} toggleReminders={toggleReminders} />);
    expect(screen.queryByText('Testar notificação')).toBeNull();
    fireEvent.click(screen.getByRole('radio', { name: /Notificar tudo/ }));
    await waitFor(() => expect(updateProfile).toHaveBeenLastCalledWith({ notifyLevel: null }));
    await waitFor(() => expect(toggleReminders).toHaveBeenCalledTimes(2));
  });

  it('NotificationsSection (corrida): sem horário de treino nem sono e respiração', () => {
    render(<NotificationsSection user={user()} updateProfile={vi.fn()} toast={vi.fn()} remindersEnabled toggleReminders={vi.fn()} running />);
    expect(screen.queryByLabelText('Horário em que costumo treinar')).toBeNull();
    expect(screen.queryByLabelText('😴 Hora de dormir')).toBeNull();
    expect(screen.getByLabelText(/E-mails de resumo semanal/)).toBeTruthy();
  });

  it('NotificationsSection: aparelho desligado mostra o botão de ativar; teste envia notificação', async () => {
    const toggleReminders = vi.fn();
    const toast = vi.fn();
    const { rerender } = render(<NotificationsSection user={user()} updateProfile={vi.fn()} toast={toast} remindersEnabled={false} toggleReminders={toggleReminders} />);
    fireEvent.click(screen.getByText('Ativar neste aparelho'));
    expect(toggleReminders).toHaveBeenCalled();
    rerender(<NotificationsSection user={user()} updateProfile={vi.fn()} toast={toast} remindersEnabled toggleReminders={toggleReminders} />);
    fireEvent.click(screen.getByText('Testar notificação'));
    await waitFor(() => expect(toast).toHaveBeenCalledWith('✅ Notificação enviada'));
  });

  it('NotificationsSection: erro no teste vira toast de falha', async () => {
    h.notif.sendNotification.mockRejectedValue(new Error('bloqueada'));
    const toast = vi.fn();
    render(<NotificationsSection user={user()} updateProfile={vi.fn()} toast={toast} remindersEnabled toggleReminders={vi.fn()} />);
    fireEvent.click(screen.getByText('Testar notificação'));
    await waitFor(() => expect(toast).toHaveBeenCalledWith('❌ Falhou: bloqueada'));
  });

  it('NotificationsSection: sem suporte, desabilita e explica (inclusive iOS)', () => {
    h.notif.supported = false;
    const { unmount } = render(<NotificationsSection user={user()} updateProfile={vi.fn()} toast={vi.fn()} remindersEnabled toggleReminders={vi.fn()} />);
    expect(screen.getByText('Notificações não são suportadas neste navegador.')).toBeTruthy();
    expect(screen.getByText('Testar notificação').disabled).toBe(true);
    unmount();
    h.notif.iosNotInstalled = true;
    render(<NotificationsSection user={user()} updateProfile={vi.fn()} toast={vi.fn()} remindersEnabled toggleReminders={vi.fn()} />);
    expect(screen.getByText(/No iPhone\/iPad/)).toBeTruthy();
  });

  it('ExportSection: chama onExport com cada exportador e desabilita durante exportação', () => {
    const onExport = vi.fn();
    const { rerender } = render(<ExportSection exporting={false} onExport={onExport} />);
    fireEvent.click(screen.getByText('📊 Resumo (CSV)'));
    fireEvent.click(screen.getByText('💾 Backup completo (JSON)'));
    fireEvent.click(screen.getByText('🖨️ Relatório para imprimir'));
    expect(onExport.mock.calls.map(c => c[1])).toEqual(['o resumo (CSV)', 'o backup (JSON)', 'o relatório']);
    expect(onExport.mock.calls.every(c => typeof c[0] === 'function')).toBe(true);
    rerender(<ExportSection exporting onExport={onExport} />);
    expect(screen.getByText('📊 Resumo (CSV)').disabled).toBe(true);
  });
});
