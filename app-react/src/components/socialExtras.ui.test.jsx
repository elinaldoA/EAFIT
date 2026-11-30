// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';

const h = vi.hoisted(() => ({
  toast: vi.fn(),
  ch: { fetchMyChallenges: vi.fn(), fetchOfficialChallenges: vi.fn(), createChallenge: vi.fn(), fetchLeaderboard: vi.fn() },
  fr: {
    fetchMyFriendProfile: vi.fn(), fetchMyFriends: vi.fn(), fetchFeed: vi.fn(), fetchFriendLeaderboard: vi.fn(), setShareActivity: vi.fn(),
  },
  auth: { user: { id: 'u1', user_metadata: {} }, updateProfile: vi.fn() },
  restore: { restoreBackup: vi.fn() },
}));

vi.mock('../lib/supabase', () => ({ db: {} }));
vi.mock('../context/useToast', () => ({ useToast: () => h.toast }));
vi.mock('../context/useAuth', () => ({ useAuth: () => h.auth }));
vi.mock('../lib/challenges', async orig => ({ ...(await orig()), ...h.ch }));
vi.mock('../lib/friends', async orig => ({ ...(await orig()), ...h.fr }));
vi.mock('../lib/backupRestore', async orig => ({ ...(await orig()), restoreBackup: (...a) => h.restore.restoreBackup(...a) }));
vi.mock('./Loading', () => ({ default: ({ label }) => <div>{label}</div> }));

import Challenges from './Challenges';
import Friends from './Friends';
import RestoreBackup from './RestoreBackup';
import ProfileAccountSection from './ProfileAccountSection';
import { NotificationsSection } from './ProfilePreferencesSection';

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  h.ch.fetchMyChallenges.mockResolvedValue([]);
  h.ch.fetchOfficialChallenges.mockResolvedValue([]);
  h.ch.createChallenge.mockResolvedValue('id');
  h.ch.fetchLeaderboard.mockResolvedValue([{ name: 'Ana', score: 12500, rank: 1, isMe: true }]);
  h.fr.fetchMyFriendProfile.mockResolvedValue({ code: 'ABC123', share: true });
  h.fr.fetchMyFriends.mockResolvedValue([{ id: 1, name: 'Bia', status: 'friend', week: 3 }]);
  h.fr.fetchFeed.mockResolvedValue([]);
  h.fr.fetchFriendLeaderboard.mockResolvedValue([{ name: 'Você', score: 9000, isMe: true }, { name: 'Bia', score: 12000, isMe: false }]);
  h.auth.user = { id: 'u1', user_metadata: {} };
  h.auth.updateProfile.mockResolvedValue({});
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('Challenges: métrica e meta do grupo', () => {
  it('cria um desafio de volume com meta do grupo', async () => {
    render(<Challenges />);
    fireEvent.click(await screen.findByText('+ Criar desafio'));
    fireEvent.change(screen.getByLabelText('Nome do desafio'), { target: { value: 'Mês do ferro' } });
    fireEvent.change(screen.getByLabelText('O que o placar mede'), { target: { value: 'volume' } });
    fireEvent.change(screen.getByLabelText('Meta do grupo'), { target: { value: '50000' } });
    fireEvent.click(screen.getByText('Criar desafio'));
    await waitFor(() => expect(h.ch.createChallenge).toHaveBeenCalledWith('Mês do ferro', expect.any(String), expect.any(String), { metric: 'volume', teamGoal: 50000 }));
  });
  it('sequência não tem meta do grupo', async () => {
    render(<Challenges />);
    fireEvent.click(await screen.findByText('+ Criar desafio'));
    fireEvent.change(screen.getByLabelText('O que o placar mede'), { target: { value: 'sequencia' } });
    expect(screen.queryByLabelText('Meta do grupo')).toBeNull();
  });
  it('meta do grupo inválida mostra o erro e não cria', async () => {
    render(<Challenges />);
    fireEvent.click(await screen.findByText('+ Criar desafio'));
    fireEvent.change(screen.getByLabelText('Nome do desafio'), { target: { value: 'Mês do ferro' } });
    fireEvent.change(screen.getByLabelText('Meta do grupo'), { target: { value: '-4' } });
    fireEvent.click(screen.getByText('Criar desafio'));
    expect((await screen.findByRole('alert')).textContent).toMatch(/Meta do grupo: um número de 1 a/);
    expect(h.ch.createChallenge).not.toHaveBeenCalled();
  });
  it('mostra a meta do grupo e o placar na unidade da métrica', async () => {
    h.ch.fetchMyChallenges.mockResolvedValue([{
      id: 'c1', title: 'Ferro', invite_code: 'XYZ', start_date: '2020-01-01', end_date: '2099-01-01', members: 3, score: 12500, rank: 1,
      metric: 'volume', teamGoal: 50000, teamTotal: 20000,
    }]);
    render(<Challenges />);
    fireEvent.click(await screen.findByText('Ferro'));
    expect(await screen.findByText(/Meta do grupo: 20\.?000 kg de 50\.?000 kg/)).toBeTruthy();
    expect(screen.getByRole('progressbar', { name: 'Meta do grupo' }).getAttribute('aria-valuenow')).toBe('40');
    await waitFor(() => expect(screen.getByText(/12\.?500 kg/)).toBeTruthy());
  });
});

describe('Friends: ranking por período e métrica; privacidade do feed', () => {
  it('semana + dias é o ranking de sempre, sem chamar o servidor novo', async () => {
    render(<Friends myWeek={4} />);
    expect(await screen.findByText('Ranking entre amigos')).toBeTruthy();
    expect(screen.getAllByText(/^[12]º/).length).toBe(2);
    expect(h.fr.fetchFriendLeaderboard).not.toHaveBeenCalled();
  });
  it('trocar a métrica ou o período busca o ranking novo', async () => {
    render(<Friends myWeek={4} />);
    await screen.findByText('Ranking entre amigos');
    fireEvent.change(screen.getByLabelText('O que o ranking mede'), { target: { value: 'volume' } });
    await waitFor(() => expect(h.fr.fetchFriendLeaderboard).toHaveBeenCalledWith('semana', 'volume'));
    expect(await screen.findByText(/1º Bia/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Período do ranking'), { target: { value: 'mes' } });
    await waitFor(() => expect(h.fr.fetchFriendLeaderboard).toHaveBeenCalledWith('mes', 'volume'));
  });
  it('servidor sem a função nova: avisa em vez de quebrar', async () => {
    h.fr.fetchFriendLeaderboard.mockRejectedValue(new Error('missing'));
    render(<Friends myWeek={4} />);
    await screen.findByText('Ranking entre amigos');
    fireEvent.change(screen.getByLabelText('O que o ranking mede'), { target: { value: 'sequencia' } });
    expect(await screen.findByText('Esse ranking não está disponível agora.')).toBeTruthy();
  });
  it('escolher o que aparece no feed grava na conta e no aparelho', async () => {
    render(<Friends myWeek={4} />);
    const box = await screen.findByLabelText('Recordes');
    expect(box.checked).toBe(true);
    fireEvent.click(box);
    await waitFor(() => expect(h.auth.updateProfile).toHaveBeenCalledWith({ friendShare: { workouts: true, records: false } }));
    expect(JSON.parse(localStorage.getItem('friend_share_kinds')).records).toBe(false);
  });
  it('falha ao salvar a escolha: volta ao que era e avisa', async () => {
    h.auth.updateProfile.mockResolvedValue({ error: new Error('x') });
    render(<Friends myWeek={4} />);
    fireEvent.click(await screen.findByLabelText('Treinos concluídos e sequência'));
    await waitFor(() => expect(h.toast).toHaveBeenCalledWith('❌ Não foi possível salvar'));
    expect(JSON.parse(localStorage.getItem('friend_share_kinds')).workouts).toBe(true);
  });
});

describe('Horário silencioso (Perfil → Notificações)', () => {
  const props = () => ({ user: h.auth.user, updateProfile: h.auth.updateProfile, toast: h.toast, remindersEnabled: true, toggleReminders: vi.fn() });
  it('grava início e fim como números; "Desligado" limpa', async () => {
    render(<NotificationsSection {...props()} />);
    fireEvent.change(screen.getByLabelText('das'), { target: { value: '22' } });
    await waitFor(() => expect(h.auth.updateProfile).toHaveBeenCalledWith({ quietFrom: 22 }));
    fireEvent.change(screen.getAllByLabelText('até as')[0], { target: { value: '7' } });
    await waitFor(() => expect(h.auth.updateProfile).toHaveBeenCalledWith({ quietTo: 7 }));
    fireEvent.change(screen.getByLabelText('das'), { target: { value: '' } });
    await waitFor(() => expect(h.auth.updateProfile).toHaveBeenCalledWith({ quietFrom: null }));
  });
  it('com a faixa ativa, explica o que fica sem aviso', () => {
    h.auth.user = { id: 'u1', user_metadata: { quietFrom: 22, quietTo: 7 } };
    render(<NotificationsSection {...props()} />);
    expect(screen.getByText(/Sem lembretes nem incentivos das 22h às 7h/)).toBeTruthy();
  });
});

describe('RestoreBackup', () => {
  const file = text => new File([text], 'backup.json', { type: 'application/json' });
  const pick = async text => {
    const input = screen.getByLabelText('Arquivo de backup');
    Object.defineProperty(input, 'files', { value: [file(text)], configurable: true });
    fireEvent.change(input);
  };
  const BACKUP = JSON.stringify({ exportedAt: '2026-10-01T10:00:00Z', workouts: [{ id: 'w', workout_date: '2026-09-01' }], weightLogs: [{ log_date: '2026-09-01', peso: 70 }] });

  it('mostra o que tem no arquivo e só restaura depois de confirmar', async () => {
    h.restore.restoreBackup.mockResolvedValue({ restored: { workouts: 1, weights: 1 }, failed: [] });
    render(<RestoreBackup userId="u1" updateProfile={vi.fn()} toast={h.toast} />);
    await pick(BACKUP);
    expect(await screen.findByText(/Backup de 2026-10-01: 1 treinos, 1 pesos/)).toBeTruthy();
    expect(h.restore.restoreBackup).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('Restaurar agora'));
    await waitFor(() => expect(h.toast).toHaveBeenCalledWith('✅ Backup restaurado: 2 itens'));
    expect(h.restore.restoreBackup).toHaveBeenCalledWith('u1', expect.objectContaining({ exportedAt: expect.any(String) }), expect.any(Object));
    expect(screen.queryByText('Restaurar agora')).toBeNull();
  });
  it('arquivo que não é backup: mensagem e nada para confirmar', async () => {
    render(<RestoreBackup userId="u1" updateProfile={vi.fn()} toast={h.toast} />);
    await pick('{"oi":1}');
    expect((await screen.findByRole('alert')).textContent).toMatch(/não parece um backup/);
    await pick('não é json');
    await waitFor(() => expect(screen.getByRole('alert').textContent).toMatch(/não é um JSON válido/));
    expect(screen.queryByText('Restaurar agora')).toBeNull();
  });
  it('restauração em parte avisa quais seções falharam; cancelar descarta', async () => {
    h.restore.restoreBackup.mockResolvedValue({ restored: { workouts: 1 }, failed: ['water'] });
    render(<RestoreBackup userId="u1" updateProfile={vi.fn()} toast={h.toast} />);
    await pick(BACKUP);
    fireEvent.click(await screen.findByText('Restaurar agora'));
    await waitFor(() => expect(h.toast).toHaveBeenCalledWith('⚠️ Restaurado em parte: 1 itens (falhou: water)'));
    await pick(BACKUP);
    fireEvent.click(await screen.findByText('Cancelar'));
    expect(screen.queryByText('Restaurar agora')).toBeNull();
  });
});

describe('Conta: sair de todos os aparelhos', () => {
  const base = { user: { email: 'a@b.com' }, newEmail: '', setNewEmail: vi.fn(), newPassword: '', setNewPassword: vi.fn(), onUpdateEmail: vi.fn(), onUpdatePassword: vi.fn(), onDeleteAccount: vi.fn() };
  it('pede confirmação antes de encerrar as sessões', () => {
    const onLogoutEverywhere = vi.fn();
    render(<ProfileAccountSection {...base} onLogoutEverywhere={onLogoutEverywhere} />);
    fireEvent.click(screen.getByText('🔒 Sair de todos os aparelhos'));
    expect(onLogoutEverywhere).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('Sair de todos'));
    expect(onLogoutEverywhere).toHaveBeenCalledTimes(1);
  });
  it('dá para desistir; sem a função, o botão nem aparece', () => {
    const { unmount } = render(<ProfileAccountSection {...base} onLogoutEverywhere={vi.fn()} />);
    fireEvent.click(screen.getByText('🔒 Sair de todos os aparelhos'));
    fireEvent.click(screen.getAllByText('Cancelar')[0]);
    expect(screen.getByText('🔒 Sair de todos os aparelhos')).toBeTruthy();
    unmount();
    render(<ProfileAccountSection {...base} />);
    expect(screen.queryByText('🔒 Sair de todos os aparelhos')).toBeNull();
  });
});
