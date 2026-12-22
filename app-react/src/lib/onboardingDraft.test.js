// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { loadOnboardingDraft, saveOnboardingDraft, clearOnboardingDraft } from './onboardingDraft';

const NOW = 1_800_000_000_000;
const DAY = 24 * 60 * 60 * 1000;
beforeEach(() => localStorage.clear());

describe('rascunho do onboarding', () => {
  it('guarda e devolve as respostas, com o passo', () => {
    saveOnboardingDraft('u1', { nome: 'Ana', sexo: 'F', idade: '28', peso: '60', altura: '165', nivel: 'iniciante', limitacoes: ['joelho'], step: 1 }, NOW);
    expect(loadOnboardingDraft('u1', NOW)).toMatchObject({ nome: 'Ana', sexo: 'F', idade: '28', limitacoes: ['joelho'], step: 1 });
  });

  it('é por conta e não guarda campos fora da lista (senha, e-mail)', () => {
    saveOnboardingDraft('u1', { nome: 'Ana', password: 'segredo123', email: 'a@b.com' }, NOW);
    expect(localStorage.getItem('onb_draft_u1')).not.toMatch(/segredo|a@b\.com/);
    expect(loadOnboardingDraft('u2', NOW)).toBeNull();
  });

  it('formulário vazio não vira rascunho e apaga o anterior', () => {
    saveOnboardingDraft('u1', { nome: 'Ana' }, NOW);
    saveOnboardingDraft('u1', { nome: '', limitacoes: [] }, NOW);
    expect(loadOnboardingDraft('u1', NOW)).toBeNull();
  });

  it('expira em 14 dias e ignora valor quebrado', () => {
    saveOnboardingDraft('u1', { nome: 'Ana' }, NOW);
    expect(loadOnboardingDraft('u1', NOW + 13 * DAY)).not.toBeNull();
    expect(loadOnboardingDraft('u1', NOW + 15 * DAY)).toBeNull();
    localStorage.setItem('onb_draft_u1', '{quebrado');
    expect(loadOnboardingDraft('u1', NOW)).toBeNull();
  });

  it('clear apaga', () => {
    saveOnboardingDraft('u1', { nome: 'Ana' }, NOW);
    clearOnboardingDraft('u1');
    expect(loadOnboardingDraft('u1', NOW)).toBeNull();
  });
});
