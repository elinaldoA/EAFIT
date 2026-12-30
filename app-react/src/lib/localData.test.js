// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { clearUserLocalData, claimLocalData } from './localData';

beforeEach(() => localStorage.clear());

function seed() {
  localStorage.setItem('set_Supino_1_done', 'true');
  localStorage.setItem('treino_Segunda', 'true');
  localStorage.setItem('profile_peso', '80');
  localStorage.setItem('pendingSyncQueue', '[{"id":"1"}]');
  localStorage.setItem('pr_best', '{"userId":"u1","items":{}}');
  localStorage.setItem('theme', 'dark');
  localStorage.setItem('app_lang', 'en');
}

describe('clearUserLocalData', () => {
  it('remove cache e fila do usuário, mantém tema e idioma', () => {
    seed();
    clearUserLocalData();
    expect(localStorage.getItem('set_Supino_1_done')).toBeNull();
    expect(localStorage.getItem('treino_Segunda')).toBeNull();
    expect(localStorage.getItem('profile_peso')).toBeNull();
    expect(localStorage.getItem('pendingSyncQueue')).toBeNull();
    expect(localStorage.getItem('pr_best')).toBeNull();
    expect(localStorage.getItem('theme')).toBe('dark');
    expect(localStorage.getItem('app_lang')).toBe('en');
  });
});

describe('claimLocalData', () => {
  it('sem dono registrado só registra, sem apagar', () => {
    seed();
    claimLocalData('u1');
    expect(localStorage.getItem('set_Supino_1_done')).toBe('true');
  });

  it('mesmo usuário mantém os dados', () => {
    claimLocalData('u1');
    seed();
    claimLocalData('u1');
    expect(localStorage.getItem('treino_Segunda')).toBe('true');
  });

  it('outro usuário no mesmo aparelho começa limpo', () => {
    claimLocalData('u1');
    seed();
    claimLocalData('u2');
    expect(localStorage.getItem('treino_Segunda')).toBeNull();
    expect(localStorage.getItem('pendingSyncQueue')).toBeNull();
    expect(localStorage.getItem('theme')).toBe('dark');
  });
});

describe('atividade em andamento', () => {
  it('some para a outra conta e volta para o dono', () => {
    claimLocalData('u1');
    localStorage.setItem('eafit_live_ride', '{"id":"a"}');
    clearUserLocalData();
    claimLocalData('u2');
    expect(localStorage.getItem('eafit_live_ride')).toBeNull();
    clearUserLocalData();
    claimLocalData('u1');
    expect(localStorage.getItem('eafit_live_ride')).toBe('{"id":"a"}');
  });

  it('conta excluída não deixa atividade guardada', () => {
    claimLocalData('u1');
    localStorage.setItem('eafit_live_run', '{"id":"a"}');
    clearUserLocalData({ discard: true });
    claimLocalData('u1');
    expect(localStorage.getItem('eafit_live_run')).toBeNull();
  });
});

describe('saída e exclusão', () => {
  const health = ['nutricaoEntries_2026-01-02:u1', 'nutricao_2026-01-02', 'proteina_2026-01-02', 'agua_2026-01-02:u1', 'nutritionPlan_u1', 'customFoods_u1', 'exnote_u1_Supino', 'water_caffeine_2026-01-02', 'workout_kcal_2026-01-02'];

  it('não deixa dados de saúde no aparelho', () => {
    claimLocalData('u1');
    health.forEach(k => localStorage.setItem(k, '1'));
    clearUserLocalData();
    expect(health.filter(k => localStorage.getItem(k) != null)).toEqual([]);
  });

  it('a fila do dono volta só para ele', () => {
    claimLocalData('u1');
    localStorage.setItem('pendingSyncQueue', '[{"id":"1"}]');
    localStorage.setItem('eafit_walks_pending', '{"u1":[{"client_id":"w"}]}');
    clearUserLocalData();
    claimLocalData('u2');
    expect(localStorage.getItem('pendingSyncQueue')).toBeNull();
    clearUserLocalData();
    claimLocalData('u1');
    expect(localStorage.getItem('pendingSyncQueue')).toBe('[{"id":"1"}]');
    expect(localStorage.getItem('eafit_walks_pending')).toContain('"w"');
  });

  it('exclusão de conta apaga filas e marcas dela, sem mexer nas de outra', () => {
    claimLocalData('u1');
    localStorage.setItem('pendingSyncQueue', '[{"id":"1"}]');
    localStorage.setItem('eafit_rides_pending', '{"u1":[1],"u2":[2]}');
    localStorage.setItem('eafit_walks_pending', '{"u1":[1]}');
    localStorage.setItem('eafit_tutorial_done:aluno:u1', '1');
    localStorage.setItem('eafit_tutorial_done:aluno:u2', '1');
    clearUserLocalData({ discard: true });
    expect(localStorage.getItem('eafit_rides_pending')).toBe('{"u2":[2]}');
    expect(localStorage.getItem('eafit_walks_pending')).toBeNull();
    expect(localStorage.getItem('eafit_tutorial_done:aluno:u1')).toBeNull();
    expect(localStorage.getItem('eafit_tutorial_done:aluno:u2')).toBe('1');
    claimLocalData('u1');
    expect(localStorage.getItem('pendingSyncQueue')).toBeNull();
  });

  it('chave por data antiga passa a ser do usuário atual', () => {
    localStorage.setItem('agua_2026-01-02', '500');
    claimLocalData('u1');
    expect(localStorage.getItem('agua_2026-01-02')).toBeNull();
    expect(localStorage.getItem('agua_2026-01-02:u1')).toBe('500');
  });
});
