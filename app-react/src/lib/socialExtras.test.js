// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';

const h = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock('./supabase', () => ({ db: { rpc: (...a) => h.rpc(...a) } }));
vi.mock('./tracking', () => ({ trackFeature: vi.fn() }));

import {
  METRICS, METRIC_INFO, formatScore, teamProgress, validateChallenge, createChallenge, fetchMyChallenges,
} from './challenges';
import {
  readShareKinds, syncShareKinds, postActivity, rankScores, fetchFriendLeaderboard, RANK_PERIODS, RANK_METRICS,
} from './friends';

beforeEach(() => { h.rpc.mockReset().mockResolvedValue({ data: null, error: null }); localStorage.clear(); });

describe('desafios com métrica', () => {
  it('pontuação com a unidade certa', () => {
    expect(formatScore('dias', 1)).toBe('1 dia');
    expect(formatScore('dias', 5)).toBe('5 dias');
    expect(formatScore('volume', 12500)).toMatch(/^12[.,\s ]?500 kg$/);
    expect(formatScore('sequencia', 1)).toBe('1 dia seguido');
    expect(formatScore('sequencia', 4)).toBe('4 dias seguidos');
    expect(formatScore('dias', null)).toBe('0 dias');
  });
  it('progresso da meta do grupo, limitado a 100%', () => {
    expect(teamProgress({ teamGoal: null })).toBeNull();
    expect(teamProgress({ teamGoal: 100, teamTotal: 25 })).toBe(25);
    expect(teamProgress({ teamGoal: 100, teamTotal: 250 })).toBe(100);
    expect(teamProgress({ teamGoal: 80 })).toBe(0);
  });
  it('validação: métrica e meta do grupo', () => {
    expect(validateChallenge('Turma', 7)).toEqual({ ok: true, title: 'Turma', metric: 'dias', teamGoal: null });
    expect(validateChallenge('Turma', 7, { metric: 'volume', teamGoal: '50000' })).toEqual({ ok: true, title: 'Turma', metric: 'volume', teamGoal: 50000 });
    expect(validateChallenge('Turma', 7, { metric: 'sequencia', teamGoal: '' }).ok).toBe(true);
    expect(validateChallenge('Turma', 7, { metric: 'sequencia', teamGoal: '5' }).ok).toBe(false);
    expect(validateChallenge('Turma', 7, { metric: 'xyz' }).ok).toBe(false);
    for (const bad of ['0', '-3', '2.5', 'abc', '1000001']) expect(validateChallenge('Turma', 7, { metric: 'dias', teamGoal: bad }).ok, bad).toBe(false);
    expect(METRICS).toEqual(['dias', 'volume', 'sequencia']);
    expect(METRIC_INFO.sequencia.team).toBe(false);
  });
  it('desafio de dias e sem meta usa a função de sempre; o resto, a nova', async () => {
    h.rpc.mockResolvedValue({ data: 'id1', error: null });
    await createChallenge('A', '2026-10-01', '2026-10-07');
    expect(h.rpc).toHaveBeenLastCalledWith('create_challenge', { p_title: 'A', p_start: '2026-10-01', p_end: '2026-10-07' });
    await createChallenge('B', '2026-10-01', '2026-10-07', { metric: 'volume', teamGoal: 5000 });
    expect(h.rpc).toHaveBeenLastCalledWith('create_challenge_v2', { p_title: 'B', p_start: '2026-10-01', p_end: '2026-10-07', p_metric: 'volume', p_team_goal: 5000 });
    await createChallenge('C', '2026-10-01', '2026-10-07', { metric: 'dias', teamGoal: 30 });
    expect(h.rpc).toHaveBeenLastCalledWith('create_challenge_v2', expect.objectContaining({ p_metric: 'dias', p_team_goal: 30 }));
  });
  it('lê os campos novos e aceita o servidor sem eles', async () => {
    h.rpc.mockResolvedValue({
      data: [
        { ch_id: 'a', ch_title: 'X', ch_code: 'C', ch_start: '2026-10-01', ch_end: '2026-10-07', ch_members: 3, ch_score: 2, ch_rank: 1, ch_metric: 'volume', ch_team_goal: 1000, ch_team_total: 400 },
        { ch_id: 'b', ch_title: 'Y', ch_code: 'D', ch_start: '2026-10-01', ch_end: '2026-10-07', ch_members: 2, ch_score: 1, ch_rank: 2 },
      ],
      error: null,
    });
    const [a, b] = await fetchMyChallenges();
    expect(a).toMatchObject({ metric: 'volume', teamGoal: 1000, teamTotal: 400 });
    expect(b).toMatchObject({ metric: 'dias', teamGoal: null, teamTotal: 0 });
  });
});

describe('privacidade do feed', () => {
  it('padrão: tudo aparece; a conta pode desligar treinos e recordes', () => {
    expect(readShareKinds({})).toEqual({ workouts: true, records: true });
    expect(readShareKinds({ friendShare: { records: false } })).toEqual({ workouts: true, records: false });
    expect(readShareKinds(undefined)).toEqual({ workouts: true, records: true });
  });
  it('sem preferência salva, publica tudo', () => {
    postActivity('treino', 'a');
    postActivity('recorde', 'b');
    expect(h.rpc).toHaveBeenCalledTimes(2);
  });
  it('treino desligado também segura a sequência; recorde desligado segura só os recordes', () => {
    syncShareKinds({ friendShare: { workouts: false } });
    postActivity('treino', 'a'); postActivity('sequencia', 'b');
    expect(h.rpc).not.toHaveBeenCalled();
    postActivity('recorde', 'c');
    expect(h.rpc).toHaveBeenCalledWith('post_activity', { p_kind: 'recorde', p_title: 'c', p_detail: null });
    h.rpc.mockClear();
    syncShareKinds({ friendShare: { records: false } });
    postActivity('recorde', 'd');
    expect(h.rpc).not.toHaveBeenCalled();
    postActivity('treino', 'e');
    expect(h.rpc).toHaveBeenCalledTimes(1);
  });
  it('preferência corrompida no aparelho não impede de publicar', () => {
    localStorage.setItem('friend_share_kinds', '{oops');
    postActivity('treino', 'a');
    expect(h.rpc).toHaveBeenCalledTimes(1);
  });
});

describe('ranking de amigos', () => {
  it('ordena, dá posição e empate divide a mesma', () => {
    const rows = rankScores([
      { name: 'Bia', score: 10, isMe: false }, { name: 'Você', score: 10, isMe: true }, { name: 'Ana', score: 30, isMe: false }, { name: 'Caio', score: 0, isMe: false },
    ]);
    expect(rows.map(r => `${r.rank} ${r.name}`)).toEqual(['1 Ana', '2 Você', '2 Bia', '4 Caio']);
  });
  it('chama a função certa e troca o nome da própria pessoa', async () => {
    h.rpc.mockResolvedValue({ data: [{ lb_name: '', lb_score: 5, lb_is_me: true }, { lb_name: 'Ana', lb_score: 7, lb_is_me: false }], error: null });
    const rows = await fetchFriendLeaderboard('mes', 'volume');
    expect(h.rpc).toHaveBeenCalledWith('friend_leaderboard', { p_period: 'mes', p_metric: 'volume' });
    expect(rows).toEqual([{ name: 'Você', score: 5, isMe: true }, { name: 'Ana', score: 7, isMe: false }]);
    h.rpc.mockResolvedValue({ data: null, error: new Error('x') });
    await expect(fetchFriendLeaderboard('semana', 'dias')).rejects.toThrow();
    expect(RANK_PERIODS).toEqual(['semana', 'mes']);
    expect(RANK_METRICS).toEqual(['dias', 'volume', 'sequencia']);
  });
});
