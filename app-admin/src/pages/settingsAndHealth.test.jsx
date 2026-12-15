// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

const { st, hl } = vi.hoisted(() => ({
  st: {
    fetchSettings: vi.fn(), saveSetting: vi.fn(), fetchModuleStats: vi.fn(),
    fetchModuleBetaUsers: vi.fn(), setModuleBeta: vi.fn(), searchBetaCandidates: vi.fn(),
  },
  hl: { fetchHealth: vi.fn() },
}));

vi.mock('../lib/supabase', () => ({ db: {} }));
vi.mock('../context/useAdminAuth', () => ({ useAdminAuth: () => ({ adminUser: { id: 'adm1' } }) }));
vi.mock('../lib/appSettings', async orig => ({ ...(await orig()), ...st }));
vi.mock('../lib/health', async orig => ({ ...(await orig()), ...hl }));

import AppSettings from './AppSettings';
import SystemHealth from './SystemHealth';

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(window, 'confirm').mockReturnValue(true);
});

// As configurações são divididas em grupos: abre o grupo antes de mexer nele.
async function openGroup(name) {
  fireEvent.click(await screen.findByRole('button', { name }));
}

describe('AppSettings', () => {
  const base = {
    maintenance: { enabled: false, message: '' },
    banner: { enabled: false, message: '', level: 'info', linkUrl: '', linkLabel: '', version: 2 },
    flags: { feedback: false },
    moved: { enabled: false, url: '' },
    season: { enabled: false, periods: [] },
    minVersion: { version: '', mode: 'warn', message: '' },
    modules: { enabled: [] },
  };

  beforeEach(() => {
    st.fetchSettings.mockResolvedValue(base);
    st.saveSetting.mockResolvedValue();
    st.fetchModuleBetaUsers.mockResolvedValue([]);
    st.setModuleBeta.mockResolvedValue();
    st.searchBetaCandidates.mockResolvedValue([]);
    st.fetchModuleStats.mockResolvedValue({
      musculacao: { users: 120, new30: 10, program: 0, runners30: 1, runs30: 2, km30: 8 },
      corrida: { users: 4, new30: 2, program: 3, runners30: 3, runs30: 9, km30: 41.5 },
    });
  });

  const saveButtons = () => screen.getAllByRole('button', { name: 'Salvar' });

  it('mostra erro de carregamento', async () => {
    st.fetchSettings.mockRejectedValue(new Error('rls'));
    render(<AppSettings />);
    expect(await screen.findByText('rls')).toBeTruthy();
  });

  it('manutenção: Salvar só habilita com alteração e confirma antes de ligar', async () => {
    render(<AppSettings />);
    await screen.findByText('Modo manutenção');
    expect(saveButtons()[0].disabled).toBe(true);
    fireEvent.click(screen.getAllByRole('checkbox')[0]);
    fireEvent.change(screen.getByLabelText(/Mensagem exibida/), { target: { value: ' Voltamos às 14h ' } });
    fireEvent.click(saveButtons()[0]);
    expect(window.confirm).toHaveBeenCalled();
    await waitFor(() => expect(st.saveSetting).toHaveBeenCalledWith('maintenance', { enabled: true, message: 'Voltamos às 14h' }, 'adm1'));
    expect(await screen.findByText('Salvo.')).toBeTruthy();
    expect(st.fetchSettings).toHaveBeenCalledTimes(2);
  });

  it('manutenção: cancelar a confirmação não salva', async () => {
    window.confirm.mockReturnValue(false);
    render(<AppSettings />);
    await screen.findByText('Modo manutenção');
    fireEvent.click(screen.getAllByRole('checkbox')[0]);
    fireEvent.click(saveButtons()[0]);
    expect(st.saveSetting).not.toHaveBeenCalled();
  });

  it('manutenção: Desfazer restaura o rascunho', async () => {
    render(<AppSettings />);
    await screen.findByText('Modo manutenção');
    const box = screen.getAllByRole('checkbox')[0];
    fireEvent.click(box);
    expect(box.checked).toBe(true);
    fireEvent.click(screen.getAllByText('Desfazer')[0]);
    expect(screen.getAllByRole('checkbox')[0].checked).toBe(false);
  });

  it('manutenção: mostra erro ao salvar', async () => {
    window.confirm.mockReturnValue(true);
    st.saveSetting.mockRejectedValue(new Error('falhou'));
    render(<AppSettings />);
    await screen.findByText('Modo manutenção');
    fireEvent.click(screen.getAllByRole('checkbox')[0]);
    fireEvent.click(saveButtons()[0]);
    expect(await screen.findByText('Erro: falhou')).toBeTruthy();
  });

  it('tema de temporada: agenda vários períodos, recusa sobreposição e salva em ordem', async () => {
    render(<AppSettings />);
    await openGroup('Temporada');
    await screen.findByText('Tema de temporada');
    fireEvent.click(screen.getAllByRole('checkbox', { name: 'Ligado' }).at(-1));
    expect(screen.getByText(/Adicione pelo menos um período/)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: '+ Adicionar período' }));
    fireEvent.click(screen.getByRole('button', { name: '+ Adicionar período' }));
    const themes = () => screen.getAllByLabelText(/^Tema/);
    const starts = () => screen.getAllByLabelText('Começa em');
    const ends = () => screen.getAllByLabelText('Termina em (inclusive)');
    // sugere os temas na ordem do calendário
    expect(themes().map(el => el.value)).toEqual(['carnaval', 'pascoa']);
    fireEvent.change(themes()[0], { target: { value: 'outubro_rosa' } });
    fireEvent.change(themes()[1], { target: { value: 'halloween' } });
    expect(screen.getByText(/Informe as duas datas/)).toBeTruthy();

    fireEvent.change(starts()[1], { target: { value: '2026-10-24' } });
    fireEvent.change(ends()[1], { target: { value: '2026-11-02' } });
    fireEvent.change(starts()[0], { target: { value: '2026-10-19' } });
    fireEvent.change(ends()[0], { target: { value: '2026-10-24' } });
    expect(screen.getByText(/se sobrepõem/)).toBeTruthy();
    fireEvent.change(ends()[0], { target: { value: '2026-10-23' } });

    fireEvent.click(screen.getByRole('button', { name: '+ Adicionar período' }));
    expect(themes()[2].value).toBe('novembro_azul');
    fireEvent.change(starts()[2], { target: { value: '2026-11-03' } });
    fireEvent.change(ends()[2], { target: { value: '2026-11-30' } });
    // um período a mais, removido
    fireEvent.click(screen.getByRole('button', { name: '+ Adicionar período' }));
    fireEvent.click(screen.getByRole('button', { name: 'Remover período 4' }));

    // ligar/desligar o tema no painel vale só neste navegador e não mexe na agenda
    const panel = screen.getByRole('checkbox', { name: /Mostrar o tema também neste painel/ });
    fireEvent.click(panel);
    expect(localStorage.getItem('eafit_admin_season_off')).toBe('1');
    fireEvent.click(panel);
    expect(localStorage.getItem('eafit_admin_season_off')).toBe(null);

    const save = saveButtons();
    fireEvent.click(save[save.length - 1]);
    await waitFor(() => expect(st.saveSetting).toHaveBeenCalledWith('season', {
      enabled: true,
      periods: [
        { theme: 'outubro_rosa', startsOn: '2026-10-19', endsOn: '2026-10-23' },
        { theme: 'halloween', startsOn: '2026-10-24', endsOn: '2026-11-02' },
        { theme: 'novembro_azul', startsOn: '2026-11-03', endsOn: '2026-11-30' },
      ],
    }, 'adm1'));
  });

  it('tema de temporada: preenche a agenda do ano sem duplicar', async () => {
    render(<AppSettings />);
    await openGroup('Temporada');
    await screen.findByText('Tema de temporada');
    const year = new Date().getFullYear() + 1;
    fireEvent.click(screen.getByRole('button', { name: `Preencher ${year}` }));
    expect(screen.getAllByLabelText(/^Tema/).map(el => el.value)).toEqual(
      ['carnaval', 'pascoa', 'namorados', 'festa_junina', 'outubro_rosa', 'halloween', 'novembro_azul', 'natal', 'ano_novo']);
    expect(screen.getByText(`9 período(s) de ${year} adicionado(s). Confira as datas e salve.`)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: `Preencher ${year}` }));
    expect(screen.getByText(`Nada novo para agendar em ${year}.`)).toBeTruthy();
    expect(screen.getAllByLabelText(/^Tema/)).toHaveLength(9);
  });

  it('banner: bloqueia link inválido', async () => {
    render(<AppSettings />);
    await screen.findByText('Aviso no app');
    fireEvent.change(screen.getByLabelText(/^Link/), { target: { value: 'javascript:alert(1)' } });
    expect(screen.getByText(/O link precisa começar com/)).toBeTruthy();
    expect(saveButtons()[1].disabled).toBe(true);
  });

  it('banner: exige mensagem quando está no ar', async () => {
    render(<AppSettings />);
    await screen.findByText('Aviso no app');
    fireEvent.click(screen.getAllByRole('checkbox')[1]);
    expect(saveButtons()[1].disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Mensagem'), { target: { value: 'Novidade!' } });
    expect(saveButtons()[1].disabled).toBe(false);
  });

  it('banner: salva e incrementa a versão; prévia mostra o link', async () => {
    render(<AppSettings />);
    await screen.findByText('Aviso no app');
    fireEvent.click(screen.getAllByRole('checkbox')[1]);
    fireEvent.change(screen.getByLabelText('Mensagem'), { target: { value: 'Novidade!' } });
    fireEvent.change(screen.getByLabelText(/^Link/), { target: { value: '/novo' } });
    fireEvent.change(screen.getByLabelText('Tipo'), { target: { value: 'success' } });
    expect(screen.getByLabelText('Pré-visualização').textContent).toContain('Saiba mais');
    fireEvent.click(saveButtons()[1]);
    await waitFor(() => expect(st.saveSetting).toHaveBeenCalledWith('banner', {
      enabled: true, message: 'Novidade!', level: 'success', linkUrl: '/novo', linkLabel: '', startsOn: '', endsOn: '', version: 3,
    }, 'adm1'));
  });

  it('recursos: alterna uma flag preservando as demais', async () => {
    render(<AppSettings />);
    await openGroup('Módulos e recursos');
    await screen.findByText('Recursos do app');
    expect(screen.getAllByText('Desligado').length).toBe(1); // a flag
    expect(screen.getAllByText(/Desligado para todos/)).toHaveLength(2); // os módulos de corrida e de caminhada
    const flagBoxes = screen.getAllByRole('checkbox'); // só o grupo aberto
    fireEvent.click(flagBoxes[0]);
    await waitFor(() => expect(st.saveSetting).toHaveBeenCalledWith('flags', { feedback: false, fotos_progresso: false }, 'adm1'));
  });
});

describe('AppSettings → corrida só para algumas contas', () => {
  beforeEach(() => {
    st.fetchSettings.mockResolvedValue({
      maintenance: { enabled: false, message: '' },
      banner: { enabled: false, message: '', level: 'info', linkUrl: '', linkLabel: '', version: 2 },
      flags: {}, moved: { enabled: false, url: '' }, season: { enabled: false, periods: [] },
      minVersion: { version: '', mode: 'warn', message: '' }, modules: { enabled: [] },
    });
    st.fetchModuleStats.mockResolvedValue({});
    st.fetchModuleBetaUsers.mockResolvedValue([{ id: 'u9', email: 'ana@x.com', name: 'Ana' }]);
    st.setModuleBeta.mockResolvedValue();
    st.searchBetaCandidates.mockResolvedValue([{ id: 'u7', email: 'bia@x.com', name: 'Bia Lima' }]);
  });

  it('lista quem tem acesso e tira o acesso de uma conta', async () => {
    render(<AppSettings />);
    await openGroup('Módulos e recursos');
    expect((await screen.findAllByText('1 conta(s) com acesso liberado'))[0]).toBeTruthy(); // um bloco por módulo (corrida primeiro)
    expect(screen.getAllByText('ana@x.com')[0]).toBeTruthy();
    fireEvent.click(screen.getAllByRole('button', { name: 'Tirar acesso' })[0]);
    await waitFor(() => expect(st.setModuleBeta).toHaveBeenCalledWith('u9', 'corrida', false));
  });

  it('busca uma conta e libera o módulo só para ela', async () => {
    render(<AppSettings />);
    await openGroup('Módulos e recursos');
    await screen.findAllByText('1 conta(s) com acesso liberado');
    fireEvent.change(screen.getAllByLabelText('Buscar conta para liberar o módulo')[0], { target: { value: 'bia' } });
    fireEvent.click((await screen.findAllByRole('button', { name: 'Liberar' }))[0]);
    await waitFor(() => expect(st.setModuleBeta).toHaveBeenCalledWith('u7', 'corrida', true));
    expect(st.saveSetting).not.toHaveBeenCalled();
  });
});

describe('AppSettings → ligar para todos', () => {
  const settings = enabled => ({
    maintenance: { enabled: false, message: '' },
    banner: { enabled: false, message: '', level: 'info', linkUrl: '', linkLabel: '', version: 2 },
    flags: {}, moved: { enabled: false, url: '' }, season: { enabled: false, periods: [] },
    minVersion: { version: '', mode: 'warn', message: '' }, modules: { enabled },
  });
  beforeEach(() => {
    st.fetchModuleStats.mockResolvedValue({});
    st.fetchModuleBetaUsers.mockResolvedValue([]);
    st.saveSetting.mockResolvedValue();
  });

  it('cancelar a confirmação não liga para todos', async () => {
    st.fetchSettings.mockResolvedValue(settings([]));
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    render(<AppSettings />);
    await openGroup('Módulos e recursos');
    fireEvent.click((await screen.findAllByRole('button', { name: 'Ligar para todos' }))[0]);
    expect(confirm).toHaveBeenCalled();
    expect(st.saveSetting).not.toHaveBeenCalled();
    confirm.mockRestore();
  });

  it('com o módulo ligado, o botão desliga sem pedir confirmação', async () => {
    st.fetchSettings.mockResolvedValue(settings(['corrida']));
    render(<AppSettings />);
    await openGroup('Módulos e recursos');
    expect(await screen.findByText(/Liberado para todos/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Desligar para todos' }));
    await waitFor(() => expect(st.saveSetting).toHaveBeenCalledWith('modules', { enabled: [] }, 'adm1'));
  });
});

describe('AppSettings → módulos de esporte', () => {
  it('libera a corrida e mostra os números do módulo', async () => {
    st.fetchSettings.mockResolvedValue({
      maintenance: { enabled: false, message: '' },
      banner: { enabled: false, message: '', level: 'info', linkUrl: '', linkLabel: '', version: 2 },
      flags: {}, moved: { enabled: false, url: '' }, season: { enabled: false, periods: [] },
      minVersion: { version: '', mode: 'warn', message: '' }, modules: { enabled: [] },
    });
    st.saveSetting.mockResolvedValue();
    st.fetchModuleStats.mockResolvedValue({ corrida: { users: 4, new30: 2, program: 3, runners30: 3, runs30: 9, km30: 41.5 } });
    render(<AppSettings />);
    await openGroup('Módulos e recursos');
    await screen.findByText('Módulos de esporte');
    expect(await screen.findByText(/4 contas no módulo · 3 com programa/)).toBeTruthy();
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    fireEvent.click(screen.getAllByRole('button', { name: 'Ligar para todos' })[0]);
    expect(confirm).toHaveBeenCalled();
    await waitFor(() => expect(st.saveSetting).toHaveBeenCalledWith('modules', { enabled: ['corrida'] }, 'adm1'));
    confirm.mockRestore();
  });
});

describe('SystemHealth', () => {
  const now = () => new Date().toISOString();
  const okJobs = [
    { jobname: 'send-reminders-every-minute', active: true, schedule: '* * * * *', last_run_at: now(), runs_24h: 1440, failures_24h: 0 },
    { jobname: 'send-scheduled-broadcasts-every-minute', active: true, schedule: '* * * * *', last_run_at: now(), runs_24h: 1440, failures_24h: 0 },
    { jobname: 'send-engagement-hourly', active: true, schedule: '0 * * * *', last_run_at: now(), runs_24h: 24, failures_24h: 0 },
  ];
  const healthy = () => ({
    cron: { data: okJobs },
    http: { data: [{ status_group: '2xx', total: 10, last_at: now() }] },
    push: { data: [{ total_users: 10, users_with_push: 4, subs_total: 5, hosts: { 'fcm.googleapis.com': 4, 'web.push.apple.com': 1 } }] },
    notifications: { data: [{ kind: 'streak', label: 'Sequência', enabled: true, send_hour: 9, last_sent_at: null, sent_24h: 0, sent_7d: 3 }] },
    usage: { data: [{ table_name: '__total__', size_bytes: 5 * 1024 * 1024, est_rows: 0 }, { table_name: 'profiles', size_bytes: 2048, est_rows: 12000 }] },
    overdue: { data: 0 },
  });

  it('mostra "Tudo funcionando" e os blocos de dados', async () => {
    hl.fetchHealth.mockResolvedValue(healthy());
    render(<SystemHealth />);
    expect(await screen.findByText('Tudo funcionando.')).toBeTruthy();
    expect(screen.getByText('10 de 10', { exact: false })).toBeTruthy();
    expect(screen.getByText('40%')).toBeTruthy();
    expect(screen.getByText('Chrome / Android')).toBeTruthy();
    expect(screen.getByText('09:00')).toBeTruthy();
    expect(screen.getByText('nunca')).toBeTruthy();
    expect(screen.getByText('5.0 MB')).toBeTruthy();
    expect(screen.getByText(/2\.0 KB · ~12\.000 linhas/)).toBeTruthy();
  });

  it('lista problemas: job ausente, falhas HTTP recentes e notificações atrasadas', async () => {
    const h = healthy();
    h.cron = { data: okJobs.slice(0, 2) };
    h.http = { data: [{ status_group: '2xx', total: 5, last_at: now() }, { status_group: '5xx', total: 2, last_at: now(), sample: 'boom' }] };
    h.overdue = { data: 3 };
    hl.fetchHealth.mockResolvedValue(h);
    render(<SystemHealth />);
    expect(await screen.findByText('3 problema(s) encontrado(s)')).toBeTruthy();
    expect(screen.getByText(/não está agendado/, { selector: 'li' })).toBeTruthy();
    expect(screen.getByText('2 chamada(s) das funções com erro na última hora')).toBeTruthy();
    expect(screen.getByText('3 notificação(ões) agendada(s) atrasada(s)')).toBeTruthy();
    expect(screen.getByText('boom')).toBeTruthy();
  });

  it('mostra aviso (sem problema) para erro HTTP antigo', async () => {
    const h = healthy();
    const old = new Date(Date.now() - 5 * 3600000).toISOString();
    h.http = { data: [{ status_group: '2xx', total: 5, last_at: now() }, { status_group: '5xx', total: 1, last_at: old }] };
    hl.fetchHealth.mockResolvedValue(h);
    render(<SystemHealth />);
    expect(await screen.findByText('Nenhum problema, mas há avisos')).toBeTruthy();
    expect(screen.getByText(/só histórico/)).toBeTruthy();
  });

  it('erro em um bloco não derruba os outros', async () => {
    const h = healthy();
    h.usage = { error: 'sem permissão' };
    h.push = { error: 'indisponível' };
    hl.fetchHealth.mockResolvedValue(h);
    render(<SystemHealth />);
    expect(await screen.findByText('Não foi possível carregar: sem permissão')).toBeTruthy();
    expect(screen.getByText('Não foi possível carregar: indisponível')).toBeTruthy();
    expect(screen.getByText('Lembretes (água, sequência, resumo)')).toBeTruthy();
  });

  it('mostra o uso do Storage por bucket; sem o bloco, a tela segue normal', async () => {
    const h = healthy();
    h.storage = { data: [
      { su_bucket: 'progress-photos', su_public: false, su_objects: 1200, su_bytes: 3 * 1024 * 1024 },
      { su_bucket: 'exercise-media', su_public: true, su_objects: 4, su_bytes: 1024 * 1024 },
    ] };
    hl.fetchHealth.mockResolvedValue(h);
    render(<SystemHealth />);
    expect(await screen.findByText('Arquivos (Storage)')).toBeTruthy();
    expect(screen.getByText('4.0 MB')).toBeTruthy();
    expect(screen.getByText(/3\.0 MB · 1\.200 arquivo\(s\) · privado/)).toBeTruthy();
    expect(screen.getByText(/1\.0 MB · 4 arquivo\(s\) · público/)).toBeTruthy();
  });

  it('erro no Storage fica só no bloco dele', async () => {
    const h = healthy();
    h.storage = { error: 'sem acesso ao storage' };
    hl.fetchHealth.mockResolvedValue(h);
    render(<SystemHealth />);
    expect(await screen.findByText('Não foi possível carregar: sem acesso ao storage')).toBeTruthy();
    expect(screen.getByText('Tudo funcionando.')).toBeTruthy();
  });

  it('bloco de jobs que falhou não vira "Tudo funcionando"', async () => {
    const h = healthy();
    h.cron = { error: 'cron indisponível' };
    hl.fetchHealth.mockResolvedValue(h);
    render(<SystemHealth />);
    expect(await screen.findByText('Nenhum problema, mas há avisos')).toBeTruthy();
    expect(screen.getByText('Jobs agendados: não foi possível verificar')).toBeTruthy();
    expect(screen.queryByText('Tudo funcionando.')).toBeNull();
  });

  it('Atualizar recarrega os dados', async () => {
    hl.fetchHealth.mockResolvedValue(healthy());
    render(<SystemHealth />);
    await screen.findByText('Tudo funcionando.');
    fireEvent.click(screen.getByText('Atualizar'));
    await waitFor(() => expect(hl.fetchHealth).toHaveBeenCalledTimes(2));
  });
});

describe('SystemHealth com falha total', () => {
  it('mostra o erro e permite tentar de novo em vez de ficar carregando', async () => {
    hl.fetchHealth.mockRejectedValueOnce(new Error('rede caiu'));
    render(<SystemHealth />);
    expect(await screen.findByText(/rede caiu/)).toBeTruthy();
    expect(screen.getByText('Tentar de novo')).toBeTruthy();
  });
});
