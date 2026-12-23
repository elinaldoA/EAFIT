// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import {
  primerMode, markPrimerAnswered, readAnsweredAt, wasRecentlyAnswered, REOFFER_AFTER_DAYS,
} from './permissionPrimer';

const now = new Date('2026-12-23T12:00:00Z').getTime();
const daysAgo = d => now - d * 86400000;

describe('primerMode', () => {
  it('permissão ainda não decidida: explica e pede', () => {
    expect(primerMode('prompt', null, now)).toBe('ask');
    expect(primerMode('prompt-with-rationale', null, now)).toBe('ask');
  });

  it('bloqueada de vez: orienta a abrir as configurações, sem reabrir o pedido', () => {
    expect(primerMode('denied', null, now)).toBe('settings');
  });

  it('concedida ou sem suporte: não mostra', () => {
    expect(primerMode('granted', null, now)).toBeNull();
    expect(primerMode('unsupported', null, now)).toBeNull();
    expect(primerMode(undefined, null, now)).toBeNull();
  });

  it('"Agora não" recente: não insiste; depois do prazo volta a oferecer', () => {
    expect(primerMode('prompt', daysAgo(1), now)).toBeNull();
    expect(primerMode('denied', daysAgo(REOFFER_AFTER_DAYS - 1), now)).toBeNull();
    expect(primerMode('prompt', daysAgo(REOFFER_AFTER_DAYS + 1), now)).toBe('ask');
  });
});

describe('resposta lembrada', () => {
  beforeEach(() => localStorage.clear());

  it('guarda por tipo de permissão', () => {
    expect(readAnsweredAt('location')).toBeNull();
    markPrimerAnswered('location', now);
    expect(readAnsweredAt('location')).toBe(now);
    expect(readAnsweredAt('activity')).toBeNull();
    expect(wasRecentlyAnswered('location', now + 1000)).toBe(true);
    expect(wasRecentlyAnswered('location', now + (REOFFER_AFTER_DAYS + 1) * 86400000)).toBe(false);
  });

  it('valor inválido no armazenamento é ignorado', () => {
    localStorage.setItem('eafit_perm_primer_location', 'abc');
    expect(readAnsweredAt('location')).toBeNull();
  });
});
