// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor, act } from '@testing-library/react';

const h = vi.hoisted(() => ({ toast: vi.fn(), api: {}, builder: vi.fn(), chat: vi.fn(), schedule: vi.fn() }));

vi.mock('../lib/supabase', () => ({ db: {} }));
vi.mock('../context/useToast', () => ({ useToast: () => h.toast }));
vi.mock('../data/treinoData', () => ({ todayDate: () => '2026-10-07' }));
vi.mock('../components/LineChart', () => ({ default: ({ points, emptyMsg }) => <div data-testid="chart">{points.length ? points.map(p => p.value).join(',') : emptyMsg}</div> }));
vi.mock('../components/Skeleton', () => ({ default: () => <div data-testid="skeleton" /> }));
vi.mock('../context/useAuth', () => ({ useAuth: () => ({ user: { email: 'carlos@x.com', user_metadata: { nome: 'Carlos Lima' } } }) }));
vi.mock('../components/ChatThread', () => ({ default: (props) => {
  h.chat(props);
  props.load().then(() => props.onLoaded());
  return <><div data-testid="chat">{props.sendLabel}</div>{props.tools?.({ text: 'rascunho', setText: () => {} })}</>;
} }));
vi.mock('./QuickReplyTools', () => ({ default: ({ text }) => <div data-testid="quick-tools">{text}</div> }));
vi.mock('./ClientSessions', () => ({ default: () => <div data-testid="sessions" /> }));
vi.mock('./ClientNotes', () => ({ default: () => <div data-testid="notes" /> }));
vi.mock('./ClientGoals', () => ({ default: () => <div data-testid="goals" /> }));
vi.mock('./ClientPhotos', () => ({ default: () => <div data-testid="photos" /> }));
vi.mock('./ClientNutrition', () => ({ default: () => <div data-testid="nutrition" /> }));
vi.mock('./ClientAppointments', () => ({ default: () => <div data-testid="appointments" /> }));
vi.mock('./ClientTags', () => ({ default: ({ initial }) => <div data-testid="tags">{initial.join(',')}</div> }));
vi.mock('./ClientPlanHistory', () => ({ default: ({ version }) => <div data-testid="plan-history">{version}</div> }));
vi.mock('./PlanBuilder', () => ({
  default: (props) => {
    h.builder(props);
    return (
      <div data-testid="builder">
        <button type="button" onClick={props.onBack}>voltar builder</button>
        <button type="button" onClick={props.onSent}>enviado builder</button>
      </div>
    );
  },
}));
vi.mock('../lib/trainer', async (importActual) => ({
  ...(await importActual()),
  fetchClientDetail: (...a) => h.api.fetchClientDetail(...a),
  removeClient: (...a) => h.api.removeClient(...a),
}));
vi.mock('../lib/trainerReport', async (importActual) => ({
  ...(await importActual()),
  renderReportPdf: (...a) => h.api.renderReportPdf(...a),
  shareOrDownloadPdf: (...a) => h.api.shareOrDownloadPdf(...a),
}));
vi.mock('../lib/trainerScheduled', async (importActual) => ({
  ...(await importActual()),
  scheduleMessage: (...a) => h.schedule(...a),
}));
vi.mock('../lib/trainerPlan', async (importActual) => ({
  ...(await importActual()),
  renewPlan: (...a) => h.api.renewPlan(...a),
}));
vi.mock('../lib/trainerMessages', async (importActual) => ({
  ...(await importActual()),
  fetchTrainerThread: (...a) => h.api.fetchTrainerThread(...a),
  markThreadRead: (...a) => h.api.markThreadRead(...a),
  sendMessage: (...a) => h.api.sendMessage(...a),
}));

import ClientDetail from './ClientDetail';

const CLIENT = { id: 'c1', name: 'Ana', email: 'ana@x.com', last_day: '2026-10-05', paused: false, tags: ['Online'], planName: 'Hipertrofia', planEnd: '2026-10-10', planByMe: true };
const DETAIL = {
  profile: { meta: 'massa', nivel: 'intermediario', peso: 70.5, altura: 170, idade: 30, pesoAlvo: 68, weeklyGoal: 5 },
  training_days: ['2026-10-01', '2026-10-03', '2026-10-05', '2026-10-06', '2026-10-07'],
  weights: [{ d: '2026-09-01', v: 72 }, { d: '2026-10-01', v: 70.5 }],
  measurements: [{ d: '2026-09-01', cintura: 90 }, { d: '2026-10-01', cintura: 86.5 }],
  checkins: [{ d: '2026-10-06', energy: 4, sleep: 3, mood: 5 }],
  discomfort: [{ exercise: 'Supino Reto com Barra', d: '2026-10-02', severity: 'forte' }],
  loads: [{ exercise: 'Agachamento Livre', max: 100.5, sessions: 4 }],
  plan: { name: 'Hipertrofia', days: 5 },
};

beforeEach(() => {
  h.toast.mockReset();
  h.builder.mockReset();
  h.chat.mockReset();
  h.schedule.mockReset().mockResolvedValue('s1');
  h.api = {
    fetchClientDetail: vi.fn().mockResolvedValue(DETAIL),
    removeClient: vi.fn().mockResolvedValue(undefined),
    fetchTrainerThread: vi.fn().mockResolvedValue([]),
    markThreadRead: vi.fn().mockResolvedValue(undefined),
    sendMessage: vi.fn().mockResolvedValue(1),
    renewPlan: vi.fn().mockResolvedValue({ name: 'Hipertrofia', weeks: 8 }),
    renderReportPdf: vi.fn().mockResolvedValue(new Blob(['%PDF-x'], { type: 'application/pdf' })),
    shareOrDownloadPdf: vi.fn().mockResolvedValue('downloaded'),
  };
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const tab = name => fireEvent.click(screen.getByRole('tab', { name }));

const setup = (props = {}) => {
  const fns = { onBack: vi.fn(), onRemoved: vi.fn() };
  render(<ClientDetail client={CLIENT} {...fns} {...props} />);
  return fns;
};

describe('ClientDetail', () => {
  it('cabeçalho: nome, situação, e-mail, objetivo, nível e dados corporais', async () => {
    setup();
    expect(screen.getByText('Ana')).toBeTruthy();
    await screen.findByText(/Ganho de massa/);
    expect(screen.getByText(/ana@x.com/)).toBeTruthy();
    expect(screen.getByText(/Intermediário/)).toBeTruthy();
    expect(screen.getByText('30 anos · 70,5 kg · 170 cm · meta 68 kg')).toBeTruthy();
  });

  it('mostra o esqueleto enquanto carrega e a falha quando não consegue', async () => {
    h.api.fetchClientDetail.mockReturnValue(new Promise(() => {}));
    setup();
    expect(screen.getByTestId('skeleton')).toBeTruthy();
    cleanup();
    h.api.fetchClientDetail.mockRejectedValue(new Error('x'));
    setup();
    expect(await screen.findByText('Não foi possível carregar os dados deste aluno.')).toBeTruthy();
  });

  it('frequência: treinos em 7 dias com a meta, 30 dias, sequência e último treino', async () => {
    setup();
    await screen.findByText('Frequência');
    expect(screen.getByText('treinos em 7 dias (meta)').previousSibling.textContent).toBe('5/5');
    expect(screen.getByText('treinos em 30 dias')).toBeTruthy();
  });

  it('peso com a variação no período e o gráfico (aba Evolução)', async () => {
    setup();
    await screen.findByText('Frequência');
    tab('Evolução');
    await screen.findByText(/-1,5 kg no período/);
    expect(screen.getByTestId('chart').textContent).toBe('72,70.5');
  });

  it('desconfortos no Resumo; cargas em Treinos; medidas e check-ins em Evolução', async () => {
    setup();
    await screen.findByText('Desconfortos (30 dias)');
    expect(screen.getByText('Forte')).toBeTruthy();
    tab('Treinos');
    expect(screen.getByText('100,5 kg')).toBeTruthy();
    expect(screen.getByText('4 treino(s)', { exact: false })).toBeTruthy();
    tab('Evolução');
    expect(screen.getByText(/90 → 86.5 cm/)).toBeTruthy();
    expect(screen.getByText('Como ele tem se sentido (30 dias)')).toBeTruthy();
  });

  it('cada aba traz as suas seções', async () => {
    setup();
    expect(await screen.findByTestId('goals')).toBeTruthy();
    expect(screen.getByTestId('notes')).toBeTruthy();
    expect(screen.queryByTestId('sessions')).toBeNull();
    tab('Treinos');
    expect(screen.getByTestId('sessions')).toBeTruthy();
    expect(screen.queryByTestId('goals')).toBeNull();
    tab('Evolução');
    expect(screen.getByTestId('photos')).toBeTruthy();
    tab('Plano');
    expect(screen.getByTestId('appointments')).toBeTruthy();
    expect(screen.getByTestId('plan-history')).toBeTruthy();
    tab('Conversa');
    expect(screen.getByTestId('chat').textContent).toBe('Enviar recado');
  });

  it('cabeçalho: etiquetas, alerta de dor forte e atalhos para conversa e aula', async () => {
    setup();
    await screen.findByText('Frequência');
    expect(screen.getByTestId('tags').textContent).toBe('Online');
    expect(screen.getByText(/Relatou dor forte ou lesão: Supino Reto com Barra/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '💬 Recado' }));
    expect(screen.getByTestId('chat')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '📅 Aula' }));
    expect(screen.getByTestId('appointments')).toBeTruthy();
  });

  it('frequência por semana: 8 barras, a última com os treinos desta semana', async () => {
    setup();
    await screen.findByText('Frequência');
    const cols = document.querySelectorAll('.week-bars__col');
    expect(cols).toHaveLength(8);
    expect(cols[7].textContent).toBe('5');
    expect(cols[7].querySelector('.week-bars__bar--hit')).toBeTruthy();
  });

  it('abrir a conversa marca as respostas do aluno como lidas', async () => {
    setup();
    await screen.findByText('Frequência');
    expect(h.api.markThreadRead).not.toHaveBeenCalled();
    tab('Conversa');
    await waitFor(() => expect(h.api.markThreadRead).toHaveBeenCalledWith('c1'));
    expect(h.api.fetchTrainerThread).toHaveBeenCalledWith('c1');
  });

  it('cabeçalho mostra lesões, restrições e o telefone de emergência como link', async () => {
    h.api.fetchClientDetail.mockResolvedValue({
      ...DETAIL, profile: { ...DETAIL.profile, lesoes: 'Joelho direito', restricoes: 'Sem impacto', emergenciaNome: 'Maria', emergenciaTel: '(11) 98888-7777' },
    });
    setup();
    await screen.findByText('Frequência');
    expect(screen.getByText(/Lesões: Joelho direito/)).toBeTruthy();
    expect(screen.getByText(/Restrições: Sem impacto/)).toBeTruthy();
    expect(screen.getByText(/Emergência:/).textContent).toContain('Maria');
    expect(screen.getByRole('link', { name: '(11) 98888-7777' }).getAttribute('href')).toBe('tel:11988887777');
  });

  it('cabeçalho não mostra saúde nem emergência quando não há dados', async () => {
    setup();
    await screen.findByText('Frequência');
    expect(screen.queryByText(/Lesões:/)).toBeNull();
    expect(screen.queryByText(/Emergência:/)).toBeNull();
  });

  it('relatório: o botão só habilita com a ficha carregada, gera o PDF e baixa', async () => {
    setup();
    expect(screen.getByRole('button', { name: '📄 Relatório' }).disabled).toBe(true);
    await screen.findByText('Frequência');
    fireEvent.click(screen.getByRole('button', { name: '📄 Relatório' }));
    await waitFor(() => expect(h.api.renderReportPdf).toHaveBeenCalledTimes(1));
    const model = h.api.renderReportPdf.mock.calls[0][0];
    expect(model.name).toBe('Ana');
    expect(model.trainerName).toBe('Carlos Lima');
    expect(model.period).toBe(30);
    expect(model.plan).toEqual({ name: 'Hipertrofia', days: 5 });
    expect(model.kpis[0].value).toBe('5'); // treinos nos últimos 7 dias (01 a 07/10)
    expect(JSON.stringify(model)).not.toContain('ana@x.com');
    await waitFor(() => expect(h.api.shareOrDownloadPdf).toHaveBeenCalledWith(expect.any(Blob), 'relatorio-ana-2026-10-07.pdf', expect.stringContaining('Ana')));
    await waitFor(() => expect(h.toast).toHaveBeenCalledWith('📄 Relatório baixado'));
  });

  it('relatório: o seletor de período muda o que vai no PDF', async () => {
    setup();
    await screen.findByText('Frequência');
    const select = screen.getByLabelText('Período do relatório');
    expect([...select.options].map(o => o.value)).toEqual(['30', '60', '90']);
    expect(select.value).toBe('30');
    fireEvent.change(select, { target: { value: '90' } });
    fireEvent.click(screen.getByRole('button', { name: '📄 Relatório' }));
    await waitFor(() => expect(h.api.renderReportPdf).toHaveBeenCalledTimes(1));
    expect(h.api.renderReportPdf.mock.calls[0][0].period).toBe(90);
    expect(h.api.renderReportPdf.mock.calls[0][0].weeks).toHaveLength(13);
  });

  it('conversa: o personal ganha respostas prontas e agendamento para o aluno', async () => {
    setup();
    await screen.findByText('Frequência');
    tab('Conversa');
    await waitFor(() => expect(h.chat).toHaveBeenCalled());
    const props = h.chat.mock.calls.at(-1)[0];
    expect(screen.getByTestId('quick-tools').textContent).toBe('rascunho');
    // agendar vai só para este aluno
    await props.schedule.send('Bom treino amanhã', '2026-10-08T11:00:00.000Z');
    expect(h.schedule).toHaveBeenCalledWith(['c1'], 'Bom treino amanhã', '2026-10-08T11:00:00.000Z');
    props.schedule.onDone('2026-10-08T11:00:00.000Z');
    expect(h.toast).toHaveBeenCalledWith(expect.stringContaining('🕒 Recado agendado para'));
  });

  it('relatório: compartilhar no celular não mostra aviso de download', async () => {
    h.api.shareOrDownloadPdf.mockResolvedValue('shared');
    setup();
    await screen.findByText('Frequência');
    fireEvent.click(screen.getByRole('button', { name: '📄 Relatório' }));
    await waitFor(() => expect(h.api.shareOrDownloadPdf).toHaveBeenCalled());
    expect(h.toast).not.toHaveBeenCalled();
  });

  it('relatório: erro ao gerar avisa e libera o botão de novo', async () => {
    h.api.renderReportPdf.mockRejectedValue(new Error('boom'));
    setup();
    await screen.findByText('Frequência');
    fireEvent.click(screen.getByRole('button', { name: '📄 Relatório' }));
    await waitFor(() => expect(h.toast).toHaveBeenCalledWith('❌ Não foi possível gerar o relatório'));
    await waitFor(() => expect(screen.getByRole('button', { name: '📄 Relatório' }).disabled).toBe(false));
    expect(h.api.shareOrDownloadPdf).not.toHaveBeenCalled();
  });

  it('plano atual: com plano oferece editar e mostra o prazo; sem plano oferece montar', async () => {
    setup();
    await screen.findByText('Frequência');
    tab('Plano');
    expect(screen.getByText('5 dias por semana', { exact: false })).toBeTruthy();
    expect(screen.getByText('Vence em 3 dias')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Editar \/ enviar novo treino/ })).toBeTruthy();
    cleanup();
    h.api.fetchClientDetail.mockResolvedValue({ ...DETAIL, plan: null });
    setup();
    await screen.findByText('Frequência');
    tab('Plano');
    expect(screen.getByText('O aluno ainda não tem plano ativo.')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Montar treino/ })).toBeTruthy();
  });

  it('renovar plano: sem confirmação, avisa com Desfazer e só renova em 6s, recarregando a ficha', async () => {
    const confirm = vi.spyOn(window, 'confirm');
    setup();
    await screen.findByText('Frequência');
    tab('Plano');
    const btn = screen.getByRole('button', { name: /Renovar plano/ });
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      fireEvent.click(btn);
      expect(confirm).not.toHaveBeenCalled();
      expect(screen.getByRole('button', { name: 'Renovando…' }).disabled).toBe(true);
      expect(h.toast).toHaveBeenCalledWith(expect.stringMatching(/^Renovando o plano de .*…$/), 6000, expect.objectContaining({ action: expect.objectContaining({ label: 'Desfazer' }) }));
      expect(h.api.renewPlan).not.toHaveBeenCalled();
      await act(async () => { await vi.advanceTimersByTimeAsync(6100); });
      expect(h.api.renewPlan).toHaveBeenCalledWith('c1');
      expect(h.toast).toHaveBeenCalledWith('✅ Plano renovado');
    } finally { vi.useRealTimers(); }
    await waitFor(() => expect(h.api.fetchClientDetail).toHaveBeenCalledTimes(2));
  });

  it('renovar plano: Desfazer cancela e o aluno nunca é avisado', async () => {
    setup();
    await screen.findByText('Frequência');
    tab('Plano');
    const btn = screen.getByRole('button', { name: /Renovar plano/ });
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      fireEvent.click(btn);
      act(() => { h.toast.mock.calls.at(-1)[2].action.onClick(); });
      expect(screen.getByRole('button', { name: /Renovar plano/ }).disabled).toBe(false);
      await act(async () => { await vi.advanceTimersByTimeAsync(7000); });
      expect(h.api.renewPlan).not.toHaveBeenCalled();
    } finally { vi.useRealTimers(); }
  });

  it('renovar plano: não aparece para plano em dia nem para plano que não é meu', async () => {
    h.api.fetchClientDetail.mockResolvedValue(DETAIL);
    render(<ClientDetail client={{ ...CLIENT, planEnd: '2026-12-31' }} onBack={() => {}} onRemoved={() => {}} />);
    await screen.findByText('Frequência');
    tab('Plano');
    expect(screen.queryByRole('button', { name: /Renovar plano/ })).toBeNull();
    cleanup();
    render(<ClientDetail client={{ ...CLIENT, planByMe: false }} onBack={() => {}} onRemoved={() => {}} />);
    await screen.findByText('Frequência');
    tab('Plano');
    expect(screen.queryByRole('button', { name: /Renovar plano/ })).toBeNull();
  });

  it('montar o treino abre o editor; ao enviar volta à ficha e recarrega os dados', async () => {
    setup();
    await screen.findByText('Frequência');
    fireEvent.click(screen.getByRole('button', { name: '📋 Treino' }));
    expect(h.builder).toHaveBeenLastCalledWith(expect.objectContaining({ client: CLIENT }));
    expect(h.api.fetchClientDetail).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'enviado builder' }));
    await waitFor(() => expect(h.api.fetchClientDetail).toHaveBeenCalledTimes(2));
    await screen.findByText('Frequência');
    tab('Plano');
    expect(screen.getByTestId('plan-history').textContent).toBe('1');
    expect(screen.queryByText('Vence em 3 dias')).toBeNull(); // prazo da carteira ficou velho
  });

  it('voltar do editor volta à ficha, na mesma aba, sem recarregar', async () => {
    setup();
    await screen.findByText('Frequência');
    tab('Plano');
    fireEvent.click(screen.getByRole('button', { name: /Editar \/ enviar novo treino/ }));
    fireEvent.click(screen.getByRole('button', { name: 'voltar builder' }));
    await screen.findByText('Plano atual');
    expect(h.api.fetchClientDetail).toHaveBeenCalledTimes(1);
  });

  it('voltar aos alunos', async () => {
    const { onBack } = setup();
    fireEvent.click(screen.getByRole('button', { name: '‹ Voltar aos alunos' }));
    expect(onBack).toHaveBeenCalled();
    await screen.findByText('Frequência');
  });

  it('encerrar o acompanhamento: sem confirmação, avisa com Desfazer e só encerra em 6s, avisando o pai', async () => {
    const confirm = vi.spyOn(window, 'confirm');
    const { onRemoved } = setup();
    const btn = await screen.findByRole('button', { name: 'Encerrar acompanhamento' });
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      fireEvent.click(btn);
      expect(confirm).not.toHaveBeenCalled();
      expect(screen.getByRole('button', { name: 'Encerrando…' }).disabled).toBe(true);
      expect(h.toast).toHaveBeenCalledWith(expect.stringMatching(/^Encerrando o acompanhamento de .*…$/), 6000, expect.objectContaining({ action: expect.objectContaining({ label: 'Desfazer' }) }));
      expect(h.api.removeClient).not.toHaveBeenCalled();
      await act(async () => { await vi.advanceTimersByTimeAsync(6100); });
      expect(h.api.removeClient).toHaveBeenCalledWith('c1');
      expect(h.toast).toHaveBeenCalledWith('Vínculo encerrado');
      expect(onRemoved).toHaveBeenCalled();
    } finally { vi.useRealTimers(); }
  });

  it('Desfazer mantém o acompanhamento e nada é encerrado', async () => {
    const { onRemoved } = setup();
    const btn = await screen.findByRole('button', { name: 'Encerrar acompanhamento' });
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      fireEvent.click(btn);
      act(() => { h.toast.mock.calls.at(-1)[2].action.onClick(); });
      expect(screen.getByRole('button', { name: 'Encerrar acompanhamento' }).disabled).toBe(false);
      await act(async () => { await vi.advanceTimersByTimeAsync(7000); });
      expect(h.api.removeClient).not.toHaveBeenCalled();
      expect(onRemoved).not.toHaveBeenCalled();
    } finally { vi.useRealTimers(); }
  });

  it('erro ao encerrar avisa e não sai da ficha', async () => {
    h.api.removeClient.mockRejectedValue(new Error('not_authorized'));
    const { onRemoved } = setup();
    const btn = await screen.findByRole('button', { name: 'Encerrar acompanhamento' });
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      fireEvent.click(btn);
      await act(async () => { await vi.advanceTimersByTimeAsync(6100); });
      expect(h.toast).toHaveBeenCalledWith(expect.stringContaining('❌'));
    } finally { vi.useRealTimers(); }
    expect(onRemoved).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Encerrar acompanhamento' }).disabled).toBe(false);
  });

  it('aluno em pausa mostra até quando', async () => {
    h.api.fetchClientDetail.mockResolvedValue({ ...DETAIL, profile: { ...DETAIL.profile, pausedUntil: '2026-10-24' } });
    setup();
    expect(await screen.findByText('⏸ Em pausa até 24/10')).toBeTruthy();
  });

  it('seções sem dados não aparecem', async () => {
    h.api.fetchClientDetail.mockResolvedValue({
      profile: {}, training_days: [], weights: [], measurements: [], checkins: [], discomfort: [], loads: [], plan: null,
    });
    setup();
    await screen.findByText('Frequência');
    expect(screen.queryByText('Medidas corporais (cm)')).toBeNull();
    expect(screen.queryByText(/Desconfortos/)).toBeNull();
    tab('Treinos');
    expect(screen.queryByText(/Cargas máximas/)).toBeNull();
    tab('Evolução');
    expect(screen.queryByText('Medidas corporais (cm)')).toBeNull();
    expect(screen.getByTestId('chart').textContent).toBe('O aluno ainda não registrou o peso.');
  });
});
