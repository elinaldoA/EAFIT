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
