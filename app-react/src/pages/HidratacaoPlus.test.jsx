// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';

const h = vi.hoisted(() => ({
  toast: vi.fn(), markPending: vi.fn(), updateProfile: vi.fn(),
  waterLog: { fetchWaterLog: vi.fn(), upsertWaterLog: vi.fn(), fetchWaterLogsRange: vi.fn() },
  auth: { user: null },
}));

vi.mock('../context/useAuth', () => ({ useAuth: () => ({ user: h.auth.user, updateProfile: h.updateProfile }) }));
vi.mock('../context/useToast', () => ({ useToast: () => h.toast }));
vi.mock('../context/useWorkout', () => ({ useWorkout: () => ({ markPending: h.markPending }) }));
vi.mock('../lib/waterLog', () => h.waterLog);
vi.mock('../lib/syncQueue', () => ({ enqueue: vi.fn(), supersedeQueued: () => {} }));

import HidratacaoPage from './HidratacaoPage';
import { waterStorageKey, todayDate } from '../data/treinoData';
import { markTrained, readCaffeine } from '../lib/waterPlus';
import { enqueue } from '../lib/syncQueue';

function setUser(md = {}) { h.auth.user = { id: 'u1', user_metadata: { peso: 70, ...md } }; }

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  setUser();
  h.waterLog.fetchWaterLog.mockResolvedValue(500);
  h.waterLog.fetchWaterLogsRange.mockResolvedValue([]);
  h.waterLog.upsertWaterLog.mockResolvedValue(undefined);
  h.updateProfile.mockResolvedValue({});
});
afterEach(cleanup);

const open = async () => {
  render(<HidratacaoPage active />);
  await waitFor(() => expect(localStorage.getItem(waterStorageKey())).toBe('500'));
};

describe('meta com treino', () => {
  it('depois de treinar, a meta sobe 500 ml e a tela avisa', async () => {
    markTrained(todayDate());
    await open();
    expect(screen.getByText('🏋️ +500 ml na meta de hoje pelo treino')).toBeTruthy();
    expect(document.querySelector('.water-hero__goal').textContent).toBe('de 3,0L');
  });
  it('sem treino ou com o bônus desligado, a meta é a de base', async () => {
    await open();
    expect(screen.queryByText(/na meta de hoje pelo treino/)).toBeNull();
    expect(document.querySelector('.water-hero__goal').textContent).toBe('de 2,5L');
    cleanup();
    setUser({ waterTrainingBonus: false });
    markTrained(todayDate());
    render(<HidratacaoPage active />);
    await waitFor(() => expect(document.querySelector('.water-hero__goal').textContent).toBe('de 2,5L'));
  });
});

describe('volume livre, bebidas e garrafa', () => {
  it('o valor digitado soma na água e grava no servidor', async () => {
    await open();
    fireEvent.change(screen.getByLabelText('Quantidade em ml'), { target: { value: '350' } });
    fireEvent.click(screen.getByText('Adicionar'));
    expect(localStorage.getItem(waterStorageKey())).toBe('850');
    expect(h.waterLog.upsertWaterLog).toHaveBeenCalledWith('u1', todayDate(), 850);
  });
  it('café soma cafeína; desfazer tira água e cafeína; zerar o dia zera os dois e o desfazer devolve', async () => {
    await open();
    fireEvent.change(screen.getByLabelText('Quantidade em ml'), { target: { value: '250' } });
    fireEvent.change(screen.getByLabelText('Bebida'), { target: { value: 'cafe' } });
    fireEvent.click(screen.getByText('Adicionar'));
    expect(readCaffeine(todayDate())).toBe(100);
    expect(screen.getByText(/Cafeína de hoje: 100 mg/)).toBeTruthy();
    fireEvent.click(screen.getByText(/Desfazer \+250ml/));
    expect(readCaffeine(todayDate())).toBe(0);
    expect(localStorage.getItem(waterStorageKey())).toBe('500');

    fireEvent.change(screen.getByLabelText('Quantidade em ml'), { target: { value: '250' } });
    fireEvent.change(screen.getByLabelText('Bebida'), { target: { value: 'cafe' } });
    fireEvent.click(screen.getByText('Adicionar'));
    fireEvent.click(screen.getByText('Zerar o dia'));
    expect(readCaffeine(todayDate())).toBe(0);
    const undo = h.toast.mock.calls.at(-1)[2].action.onClick;
    undo();
    expect(readCaffeine(todayDate())).toBe(100);
    expect(localStorage.getItem(waterStorageKey())).toBe('750');
  });
  it('passar de 400 mg de cafeína avisa uma vez', async () => {
    localStorage.setItem(`water_caffeine_${todayDate()}`, '380');
    await open();
    fireEvent.change(screen.getByLabelText('Quantidade em ml'), { target: { value: '200' } });
    fireEvent.change(screen.getByLabelText('Bebida'), { target: { value: 'cafe' } });
    fireEvent.click(screen.getByText('Adicionar'));
    expect(h.toast).toHaveBeenCalledWith('☕ Você passou de 400 mg de cafeína hoje');
    h.toast.mockClear();
    fireEvent.change(screen.getByLabelText('Quantidade em ml'), { target: { value: '200' } });
    fireEvent.change(screen.getByLabelText('Bebida'), { target: { value: 'cafe' } });
    fireEvent.click(screen.getByText('Adicionar'));
    expect(h.toast).not.toHaveBeenCalledWith('☕ Você passou de 400 mg de cafeína hoje');
  });
  it('salvar a garrafa grava na conta; com garrafa salva, vira um botão rápido', async () => {
    await open();
    fireEvent.change(screen.getByLabelText('Quantidade em ml'), { target: { value: '650' } });
    fireEvent.click(screen.getByText('🧴 Salvar o valor como minha garrafa'));
    await waitFor(() => expect(h.updateProfile).toHaveBeenCalledWith({ waterBottleMl: 650 }));
    cleanup();
    setUser({ waterBottleMl: 650 });
    render(<HidratacaoPage active />);
    fireEvent.click(await screen.findByText('Minha garrafa'));
    await waitFor(() => expect(h.waterLog.upsertWaterLog).toHaveBeenCalledWith('u1', todayDate(), expect.any(Number)));
  });
});

describe('dia anterior', () => {
  it('define o total de um dia passado no servidor e mostra no gráfico', async () => {
    await open();
    fireEvent.click(screen.getByText('📅 Registrar a água de um dia anterior'));
    const yesterday = screen.getByLabelText('Dia').value;
    fireEvent.change(screen.getByLabelText('Total do dia em ml'), { target: { value: '1800' } });
    fireEvent.click(screen.getByText('Salvar'));
    await waitFor(() => expect(h.waterLog.upsertWaterLog).toHaveBeenCalledWith('u1', yesterday, 1800));
    expect(h.toast).toHaveBeenCalledWith('✅ Água do dia atualizada');
  });
  it('sem rede: vai para a fila, avisa o contexto e diz que sincroniza depois', async () => {
    await open();
    h.waterLog.upsertWaterLog.mockRejectedValue(new Error('offline'));
    fireEvent.click(screen.getByText('📅 Registrar a água de um dia anterior'));
    fireEvent.change(screen.getByLabelText('Total do dia em ml'), { target: { value: '1800' } });
    fireEvent.click(screen.getByText('Salvar'));
    await waitFor(() => expect(h.markPending).toHaveBeenCalled());
    expect(enqueue).toHaveBeenCalledWith('water_log', expect.objectContaining({ userId: 'u1', amountMl: 1800 }));
    expect(h.toast).toHaveBeenCalledWith('Sem conexão: vai sincronizar depois');
  });
});

describe('ajustes', () => {
  it('desligar o bônus e escolher a janela gravam na conta', async () => {
    await open();
    fireEvent.click(screen.getByLabelText(/Mais 500 ml na meta/));
    await waitFor(() => expect(h.updateProfile).toHaveBeenCalledWith({ waterTrainingBonus: false }));
    fireEvent.change(screen.getByLabelText('Lembrar a partir das'), { target: { value: '9' } });
    await waitFor(() => expect(h.updateProfile).toHaveBeenCalledWith({ waterFrom: 9 }));
  });
  it('falha ao salvar: avisa', async () => {
    await open();
    h.updateProfile.mockResolvedValue({ error: new Error('x') });
    fireEvent.click(screen.getByLabelText(/Só avisar se eu estiver atrás do ritmo/));
    await waitFor(() => expect(h.toast).toHaveBeenCalledWith('❌ Não foi possível salvar'));
  });
});
