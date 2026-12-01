// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, act } from '@testing-library/react';

const h = vi.hoisted(() => ({
  user: { id: 'u1', user_metadata: {} },
  saveSetState: vi.fn(),
  toast: vi.fn(),
  checkForNewPR: vi.fn(),
  postActivity: vi.fn(),
  sendPushToSelf: vi.fn(),
  coachSay: vi.fn(),
}));

vi.mock('../context/useAuth', () => ({ useAuth: () => ({ user: h.user }) }));
vi.mock('../context/useWorkout', () => ({ useWorkout: () => ({ saveSetState: h.saveSetState, workoutIds: { Segunda: 'w-seg' } }) }));
vi.mock('../context/useToast', () => ({ useToast: () => h.toast }));
vi.mock('../lib/records', () => ({ checkForNewPR: (...a) => h.checkForNewPR(...a), invalidateExerciseHistory: () => {} }));
vi.mock('../lib/coach', () => ({ coachSay: (...a) => h.coachSay(...a), noteRecord: () => {}, speechExercise: n => n, speechLoad: n => String(n) }));
vi.mock('../lib/friends', () => ({ postActivity: (...a) => h.postActivity(...a) }));
vi.mock('../lib/pushSubscriptions', () => ({ sendPushToSelf: (...a) => h.sendPushToSelf(...a) }));

import SetRow from './SetRow';
import { claimRest } from '../lib/restAdapt';

const EX = { nome: 'Supino Reto', series: '3', reps: '8-10', descanso: '60s' };
const DAY = { dia: 'Segunda' };

function setup(props = {}) {
  const bump = vi.fn();
  const onRestStart = vi.fn();
  const onFillOthers = vi.fn();
  render(<SetRow ex={EX} n={1} day={DAY} bump={bump} onRestStart={onRestStart} onFillOthers={onFillOthers} started {...props} />);
  return { bump, onRestStart, onFillOthers };
}

const carga = () => screen.getByPlaceholderText('kg');
const reps = () => screen.getByPlaceholderText('reps');
const check = () => screen.getByRole('button', { name: '✓' });

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers();
  h.user = { id: 'u1', user_metadata: {} };
  h.saveSetState.mockReset().mockResolvedValue('w-id');
  h.toast.mockReset();
  h.coachSay.mockReset();
  h.checkForNewPR.mockReset().mockResolvedValue(false);
  h.postActivity.mockReset();
  h.sendPushToSelf.mockReset().mockResolvedValue(undefined);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('SetRow — gravação vinda de fora (version)', () => {
  it('relê carga, reps e o ✓ sem recriar a linha: o botão tocado continua o mesmo', () => {
    const props = { ex: EX, n: 2, day: DAY, bump: vi.fn(), onRestStart: vi.fn(), started: true };
    const { rerender } = render(<SetRow {...props} version="0" />);
    const button = check();
    localStorage.setItem('set_Segunda_Supino Reto_2_carga', '60');
    localStorage.setItem('set_Segunda_Supino Reto_2_reps', '10');
    localStorage.setItem('set_Segunda_Supino Reto_2_done', 'true');
    rerender(<SetRow {...props} version="1" />);
    expect(carga().value).toBe('60');
    expect(reps().value).toBe('10');
    expect(check()).toBe(button);
    expect(button.getAttribute('aria-pressed')).toBe('true');
  });

  it('digitar as reps da Série 1 e tocar no ✓ direto marca a série, mesmo com a cópia para as outras no meio', () => {
    const props = { ex: EX, n: 1, day: DAY, bump: vi.fn(), onRestStart: vi.fn(), started: true };
    let version = 0;
    // A cópia para as outras séries muda a versão do exercício, como no WorkoutDayCard.
    const onFillOthers = () => { version += 1; view.rerender(<SetRow {...props} onFillOthers={onFillOthers} version={String(version)} />); };
    const view = render(<SetRow {...props} onFillOthers={onFillOthers} version="0" />);
    fireEvent.change(carga(), { target: { value: '60' } });
    fireEvent.change(reps(), { target: { value: '10' } });
    const button = check();
    fireEvent.blur(reps());
    expect(version).toBe(1);
    fireEvent.click(button);
    expect(check().getAttribute('aria-pressed')).toBe('true');
    expect(localStorage.getItem('set_Segunda_Supino Reto_1_done')).toBe('true');
  });
});

describe('SetRow — registro de carga e reps', () => {
  it('começa com o que já estava salvo no aparelho', () => {
    localStorage.setItem('set_Segunda_Supino Reto_1_carga', '80');
    localStorage.setItem('set_Segunda_Supino Reto_1_reps', '8');
    localStorage.setItem('set_Segunda_Supino Reto_1_done', 'true');
    setup();
    expect(carga().value).toBe('80');
    expect(reps().value).toBe('8');
    expect(check().getAttribute('aria-pressed')).toBe('true');
  });

  it('digitar guarda local na hora e salva no banco só depois da pausa', async () => {
    const { bump } = setup();
    fireEvent.change(carga(), { target: { value: '82.5' } });
    expect(localStorage.getItem('set_Segunda_Supino Reto_1_carga')).toBe('82.5');
    expect(bump).toHaveBeenCalled();
    expect(h.saveSetState).not.toHaveBeenCalled();

    await act(async () => { vi.advanceTimersByTime(800); });
    expect(h.saveSetState).toHaveBeenCalledWith('Segunda', 'Supino Reto', 1, { carga: 82.5 });
  });

  it('várias digitações seguidas viram um único salvamento', async () => {
    setup();
    fireEvent.change(carga(), { target: { value: '8' } });
    await act(async () => { vi.advanceTimersByTime(300); });
    fireEvent.change(carga(), { target: { value: '80' } });
    await act(async () => { vi.advanceTimersByTime(800); });
    expect(h.saveSetState).toHaveBeenCalledTimes(1);
    expect(h.saveSetState).toHaveBeenCalledWith('Segunda', 'Supino Reto', 1, { carga: 80 });
  });

  it('sair do campo salva na hora, sem esperar a pausa', async () => {
    setup();
    fireEvent.change(reps(), { target: { value: '10' } });
    await act(async () => { fireEvent.blur(reps()); });
    expect(h.saveSetState).toHaveBeenCalledWith('Segunda', 'Supino Reto', 1, { reps: 10 });
    await act(async () => { vi.advanceTimersByTime(2000); });
    expect(h.saveSetState).toHaveBeenCalledTimes(1);
  });

  it('campo apagado salva null', async () => {
    localStorage.setItem('set_Segunda_Supino Reto_1_carga', '80');
    setup();
    fireEvent.change(carga(), { target: { value: '' } });
    await act(async () => { fireEvent.blur(carga()); });
    expect(h.saveSetState).toHaveBeenCalledWith('Segunda', 'Supino Reto', 1, { carga: null });
  });

  it('série 1 com carga e reps preenchidos propaga para as outras séries', async () => {
    const { onFillOthers } = setup();
    fireEvent.change(carga(), { target: { value: '80' } });
    fireEvent.change(reps(), { target: { value: '10' } });
    await act(async () => { fireEvent.blur(reps()); });
    expect(onFillOthers).toHaveBeenCalledWith('80', '10');
  });

  it('não propaga a partir de séries que não são a 1ª nem com campo vazio', async () => {
    const { onFillOthers } = setup({ n: 2 });
    fireEvent.change(carga(), { target: { value: '80' } });
    fireEvent.change(reps(), { target: { value: '10' } });
    await act(async () => { fireEvent.blur(reps()); });
    expect(onFillOthers).not.toHaveBeenCalled();
  });

  it('sem usuário logado guarda local e não chama o banco', async () => {
    h.user = null;
    setup();
    fireEvent.change(carga(), { target: { value: '50' } });
    await act(async () => { fireEvent.blur(carga()); });
    expect(localStorage.getItem('set_Segunda_Supino Reto_1_carga')).toBe('50');
    expect(h.saveSetState).not.toHaveBeenCalled();
  });

  it('treino não iniciado trava os campos e o check', () => {
    setup({ started: false });
    expect(carga().disabled).toBe(true);
    expect(reps().disabled).toBe(true);
    expect(check().disabled).toBe(true);
  });
});

describe('SetRow — marcar a série', () => {
  it('marcar guarda, avisa a página, inicia o descanso do exercício e salva completed', async () => {
    const { bump, onRestStart } = setup();
    await act(async () => { fireEvent.click(check()); });
    expect(localStorage.getItem('set_Segunda_Supino Reto_1_done')).toBe('true');
    expect(bump).toHaveBeenCalled();
    expect(onRestStart).toHaveBeenCalledWith('Supino Reto', 60);
    expect(h.saveSetState).toHaveBeenCalledWith('Segunda', 'Supino Reto', 1, { completed: true });
    expect(check().getAttribute('aria-pressed')).toBe('true');
  });

  it('desmarcar não inicia descanso e salva completed:false', async () => {
    localStorage.setItem('set_Segunda_Supino Reto_1_done', 'true');
    const { onRestStart } = setup();
    await act(async () => { fireEvent.click(check()); });
    expect(onRestStart).not.toHaveBeenCalled();
    expect(h.saveSetState).toHaveBeenCalledWith('Segunda', 'Supino Reto', 1, { completed: false });
  });

  it('em bi-set avisa o grupo (onSetDone) em vez de iniciar o descanso do exercício', async () => {
    const onSetDone = vi.fn();
    const { onRestStart } = setup({ onSetDone });
    await act(async () => { fireEvent.click(check()); });
    expect(onSetDone).toHaveBeenCalledWith(1);
    expect(onRestStart).not.toHaveBeenCalled();
  });

  it('exercício sem descanso (-) não inicia o cronômetro', async () => {
    const { onRestStart } = setup({ ex: { ...EX, descanso: '-' } });
    await act(async () => { fireEvent.click(check()); });
    expect(onRestStart).not.toHaveBeenCalled();
  });

  it('sem carga numérica não confere recorde', async () => {
    setup();
    await act(async () => { fireEvent.click(check()); });
    expect(h.checkForNewPR).not.toHaveBeenCalled();
  });
});


describe('SetRow — recordes', () => {
  async function markWithCarga(user) {
    if (user) h.user = user;
    localStorage.setItem('set_Segunda_Supino Reto_1_carga', '100');
    localStorage.setItem('set_Segunda_Supino Reto_1_reps', '5');
    setup();
    await act(async () => { fireEvent.click(check()); });
  }

  it('novo recorde: confere com o id do treino, avisa, publica e manda push', async () => {
    h.checkForNewPR.mockResolvedValue(true);
    await markWithCarga();
    expect(h.checkForNewPR).toHaveBeenCalledWith('u1', 'Supino Reto', 100, '5', { workoutId: 'w-id', setNumber: 1 });
    expect(h.toast).toHaveBeenCalledWith('🏆 Novo recorde em Supino Reto!');
    expect(h.postActivity).toHaveBeenCalledWith('recorde', 'Novo recorde em Supino Reto', '100kg');
    expect(h.coachSay).toHaveBeenCalledWith('pr', { exercicio: 'Supino Reto', carga: '100' }, { queue: true });
    expect(h.sendPushToSelf).toHaveBeenCalledWith(expect.objectContaining({ body: 'Supino Reto: 100kg', tag: 'pr-Supino Reto' }));
  });

  it('sem novo recorde não avisa nem publica', async () => {
    await markWithCarga();
    expect(h.checkForNewPR).toHaveBeenCalled();
    expect(h.toast).not.toHaveBeenCalled();
    expect(h.postActivity).not.toHaveBeenCalled();
  });

  it('push de recorde respeita a preferência desligada', async () => {
    h.checkForNewPR.mockResolvedValue(true);
    await markWithCarga({ id: 'u1', user_metadata: { notifyLevel: 'basic' } });
    expect(h.toast).toHaveBeenCalled();
    expect(h.sendPushToSelf).not.toHaveBeenCalled();
  });

  it('erro na checagem do recorde não quebra a marcação', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    h.checkForNewPR.mockRejectedValue(new Error('rede'));
    await markWithCarga();
    expect(check().getAttribute('aria-pressed')).toBe('true');
    expect(h.toast).not.toHaveBeenCalled();
    err.mockRestore();
  });
});

describe('SetRow — RIR opcional', () => {
  it('só pergunta quando a série está feita', () => {
    setup();
    expect(screen.queryByRole('group', { name: 'Quantas reps ainda sobravam?' })).toBeNull();
    fireEvent.click(check());
    expect(screen.getByRole('group', { name: 'Quantas reps ainda sobravam?' })).toBeTruthy();
  });

  it('salva o RIR escolhido e limpa ao tocar de novo', () => {
    setup();
    fireEvent.click(check());
    fireEvent.click(screen.getByRole('button', { name: '2' }));
    expect(h.saveSetState).toHaveBeenLastCalledWith('Segunda', 'Supino Reto', 1, { rir: 2 });
    expect(localStorage.getItem('set_Segunda_Supino Reto_1_rir')).toBe('2');
    fireEvent.click(screen.getByRole('button', { name: '2' }));
    expect(h.saveSetState).toHaveBeenLastCalledWith('Segunda', 'Supino Reto', 1, { rir: null });
  });
});

describe('SetRow — descanso em andamento ajustado pelo RIR', () => {
  const EX90 = { ...EX, descanso: '90s' };
  const rirBtn = v => screen.getByRole('button', { name: String(v), exact: true });

  async function checkAndRest(props = {}) {
    const onRestAdjust = vi.fn();
    const { onRestStart } = setup({ ex: EX90, onRestAdjust, ...props });
    await act(async () => { fireEvent.click(check()); });
    return { onRestAdjust, onRestStart };
  }

  it('até a falha (RIR 0) alonga o descanso que já está correndo em 30 s', async () => {
    const { onRestAdjust, onRestStart } = await checkAndRest();
    expect(onRestStart).toHaveBeenCalledWith('Supino Reto', 90);
    fireEvent.click(rirBtn(0));
    expect(onRestAdjust).toHaveBeenCalledWith(30);
  });

  it('trocar o RIR ajusta só a diferença; tirar a resposta volta ao descanso do plano', async () => {
    const { onRestAdjust } = await checkAndRest();
    fireEvent.click(rirBtn(0));   // 90 → 120
    fireEvent.click(rirBtn(3));   // 120 → 75
    fireEvent.click(rirBtn(3));   // tocar de novo limpa: 75 → 90
    expect(onRestAdjust.mock.calls.map(c => c[0])).toEqual([30, -45, 15]);
  });

  it('RIR intermediário não muda nada', async () => {
    const { onRestAdjust } = await checkAndRest();
    fireEvent.click(rirBtn(2));
    expect(onRestAdjust).not.toHaveBeenCalled();
  });

  it('o descanso já acabou: o RIR anotado depois não mexe em nada', async () => {
    const { onRestAdjust } = await checkAndRest();
    await act(async () => { vi.advanceTimersByTime(91_000); });
    fireEvent.click(rirBtn(0));
    expect(onRestAdjust).not.toHaveBeenCalled();
  });

  it('descanso de outra série tomou o lugar: não ajusta o novo', async () => {
    const { onRestAdjust } = await checkAndRest();
    claimRest('Segunda|Outro Exercicio|1');
    fireEvent.click(rirBtn(0));
    expect(onRestAdjust).not.toHaveBeenCalled();
  });

  it('o descanso já nasce adaptado ao RIR da série anterior, e o ajuste parte dele', async () => {
    localStorage.setItem('set_Segunda_Supino Reto_1_rir', '0');
    const onRestAdjust = vi.fn();
    const { onRestStart } = setup({ ex: EX90, n: 2, onRestAdjust });
    await act(async () => { fireEvent.click(check()); });
    expect(onRestStart).toHaveBeenCalledWith('Supino Reto', 120);
    fireEvent.click(rirBtn(3));   // 120 → 75
    expect(onRestAdjust).toHaveBeenCalledWith(-45);
  });
});

describe('SetRow — unidade de carga em lb', () => {
  beforeEach(() => { h.user = { id: 'u1', user_metadata: { weightUnit: 'lb' } }; });

  it('mostra lb, guarda kg no aparelho e no banco', async () => {
    setup();
    const field = screen.getByPlaceholderText('lb');
    fireEvent.change(field, { target: { value: '135' } });
    expect(localStorage.getItem('set_Segunda_Supino Reto_1_carga')).toBe('61.235');
    await act(async () => { fireEvent.blur(field); });
    expect(h.saveSetState).toHaveBeenCalledWith('Segunda', 'Supino Reto', 1, { carga: 61.235 });
  });

  it('relê o valor guardado em kg já convertido para lb', () => {
    localStorage.setItem('set_Segunda_Supino Reto_1_carga', '61.235');
    setup();
    expect(screen.getByPlaceholderText('lb').value).toBe('135');
  });

  it('repete a carga nas outras séries em kg', async () => {
    const { onFillOthers } = setup();
    const field = screen.getByPlaceholderText('lb');
    fireEvent.change(field, { target: { value: '135' } });
    fireEvent.change(reps(), { target: { value: '8' } });
    await act(async () => { fireEvent.blur(reps()); });
    expect(onFillOthers).toHaveBeenCalledWith('61.235', '8');
  });

  it('o recorde é checado em kg', async () => {
    setup();
    fireEvent.change(screen.getByPlaceholderText('lb'), { target: { value: '135' } });
    fireEvent.change(reps(), { target: { value: '8' } });
    await act(async () => { fireEvent.click(check()); });
    expect(h.checkForNewPR).toHaveBeenCalledWith('u1', 'Supino Reto', 61.235, '8', expect.anything());
  });
});
