import { describe, it, expect, vi } from 'vitest';

vi.mock('./supabase', () => ({ db: {} }));

import { parseSleepMinutes, fmtSleep, summarizeSleep, sleepSeries, recoveryTip } from './sleep';

describe('parseSleepMinutes', () => {
  it('lê horas e minutos', () => {
    expect(parseSleepMinutes('7', '30')).toBe(450);
    expect(parseSleepMinutes('7,5')).toBe(450);
    expect(parseSleepMinutes('', '45')).toBe(45);
    expect(parseSleepMinutes(8)).toBe(480);
  });
  it('rejeita vazio, texto, minutos >= 60 e fora do limite', () => {
    expect(parseSleepMinutes('', '')).toBeNull();
    expect(parseSleepMinutes('abc')).toBeNull();
    expect(parseSleepMinutes('7', '60')).toBeNull();
    expect(parseSleepMinutes('-1')).toBeNull();
    expect(parseSleepMinutes('0', '10')).toBeNull();
    expect(parseSleepMinutes('19')).toBeNull();
  });
});

describe('fmtSleep', () => {
  it('formata', () => {
    expect(fmtSleep(450)).toBe('7h30');
    expect(fmtSleep(480)).toBe('8h');
    expect(fmtSleep(425)).toBe('7h05');
    expect(fmtSleep(null)).toBe('—');
  });
});

const rows = [
  { sleep_date: '2027-03-10', minutes: 360, quality: 2 },
  { sleep_date: '2027-03-12', minutes: 480, quality: 4 },
  { sleep_date: '2027-03-14', minutes: 420, quality: null },
  { sleep_date: '2027-02-01', minutes: 600, quality: 5 },
];

describe('summarizeSleep', () => {
  it('só conta os 7 dias até hoje e soma a dívida só das noites curtas', () => {
    const s = summarizeSleep(rows, 480, '2027-03-14');
    expect(s.nights).toBe(3);
    expect(s.avgMin).toBe(420);
    expect(s.debtMin).toBe(120 + 0 + 60);
    expect(s.quality).toBe(3);
    expect(s.level).toBe('ok');
  });
  it('sem registro na semana', () => {
    expect(summarizeSleep(rows, 480, '2027-04-30').nights).toBe(0);
    expect(summarizeSleep([], 480, '2027-04-30').level).toBeNull();
  });
  it('nível baixo quando a média é bem menor que a meta', () => {
    expect(summarizeSleep([{ sleep_date: '2027-03-14', minutes: 300, quality: null }], 480, '2027-03-14').level).toBe('low');
  });
});

describe('sleepSeries', () => {
  it('devolve N dias com null onde não há registro', () => {
    const s = sleepSeries(rows, '2027-03-14', 5);
    expect(s.map(p => p.date)).toEqual(['2027-03-10', '2027-03-11', '2027-03-12', '2027-03-13', '2027-03-14']);
    expect(s.map(p => p.minutes)).toEqual([360, null, 480, null, 420]);
  });
});

describe('recoveryTip', () => {
  const base = summarizeSleep(rows, 480, '2027-03-14');
  it('pede registro sem dados', () => {
    expect(recoveryTip({ summary: { nights: 0 } })).toMatch(/Registre/);
  });
  it('noite curta com treinos seguidos pede carga menor', () => {
    expect(recoveryTip({ lastNight: 300, summary: base, hardTrainings: 2 })).toMatch(/treinos seguidos/);
  });
  it('noite curta sozinha', () => {
    expect(recoveryTip({ lastNight: 300, summary: base })).toMatch(/menos de 6h/);
  });
  it('sono em dia', () => {
    expect(recoveryTip({ lastNight: 490, summary: { ...base, debtMin: 0, level: 'good' } })).toMatch(/em dia/);
  });
});

describe('hora de dormir e acordar', () => {
  it('calcula a duração atravessando a meia-noite', async () => {
    const { minutesBetween } = await import('./sleep');
    expect(minutesBetween('23:00', '07:00')).toBe(480);
    expect(minutesBetween('22:30', '06:15')).toBe(465);
    expect(minutesBetween('01:00', '08:30')).toBe(450);
    expect(minutesBetween('abc', '07:00')).toBeNull();
    expect(minutesBetween('07:00', '07:00')).toBeNull();
  });

  it('lembrete de descanso 30 min antes de dormir', async () => {
    const { windDownTime } = await import('./sleep');
    expect(windDownTime('23:00')).toBe('22:30');
    expect(windDownTime('00:10')).toBe('23:40');
    expect(windDownTime('xx')).toBeNull();
  });
});
