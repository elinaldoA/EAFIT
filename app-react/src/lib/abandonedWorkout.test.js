// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { findAbandonedDay, dropLocalTimer, ABANDONED_AFTER_MS } from './abandonedWorkout';

const days = [{ dia: 'Segunda' }, { dia: 'Terça' }];
const NOW = 1_000_000_000;
const set = (dia, status, age) => localStorage.setItem(`treino_${dia}_timer`, JSON.stringify({ status, startedAt: NOW - age }));

describe('treino abandonado', () => {
  beforeEach(() => localStorage.clear());

  it('acha o cronômetro ligado ou pausado há horas', () => {
    set('Terça', 'paused', ABANDONED_AFTER_MS + 1);
    expect(findAbandonedDay(days, NOW)).toBe(days[1]);
    dropLocalTimer('Terça');
    expect(findAbandonedDay(days, NOW)).toBeNull();
  });

  it('ignora treino em andamento, finalizado ou dado corrompido', () => {
    set('Segunda', 'running', 60000);
    set('Terça', 'finished', ABANDONED_AFTER_MS * 2);
    expect(findAbandonedDay(days, NOW)).toBeNull();
    localStorage.setItem('treino_Segunda_timer', '{');
    expect(findAbandonedDay(days, NOW)).toBeNull();
  });
});
