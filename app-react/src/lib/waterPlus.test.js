// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import {
  readWaterPrefs, waterBonusMl, effectiveWaterGoalMl, markTrained, trainedOn, cleanAmountMl, caffeineMg, addCaffeine,
  removeCaffeine, readCaffeine, pastWaterDates, waterTimesFor, shouldRemindWater, expectedWaterFraction, TRAINING_WATER_BONUS_ML,
  WATER_REMINDER_TIMES, BEVERAGES,
} from './waterPlus';
import * as server from '../../../supabase/functions/_shared/waterReminders.ts';
import { saveWorkoutKcal } from './nutritionGoals';

beforeEach(() => localStorage.clear());

describe('preferências de água', () => {
  it('padrões: bônus ligado, sem garrafa, sem janela, sem ritmo', () => {
    expect(readWaterPrefs({})).toEqual({ trainingBonus: true, bottleMl: null, from: null, to: null, onlyBehind: false });
    expect(readWaterPrefs(undefined).trainingBonus).toBe(true);
  });
  it('lê o que a conta tem e descarta o torto', () => {
    expect(readWaterPrefs({ waterTrainingBonus: false, waterBottleMl: 650, waterFrom: 8, waterTo: 20, waterOnlyBehind: true }))
      .toEqual({ trainingBonus: false, bottleMl: 650, from: 8, to: 20, onlyBehind: true });
    expect(readWaterPrefs({ waterBottleMl: 50 }).bottleMl).toBeNull();
    expect(readWaterPrefs({ waterBottleMl: 9000 }).bottleMl).toBeNull();
    expect(readWaterPrefs({ waterFrom: 3, waterTo: 30 })).toMatchObject({ from: null, to: null });
    expect(readWaterPrefs({ waterFrom: 20, waterTo: 8 })).toMatchObject({ from: null, to: null });
    expect(readWaterPrefs({ waterOnlyBehind: 'sim' }).onlyBehind).toBe(false);
  });
});

describe('meta com treino', () => {
  it('soma o extra só quando treinou e o bônus está ligado', () => {
    const on = readWaterPrefs({});
    const off = readWaterPrefs({ waterTrainingBonus: false });
    expect(waterBonusMl(on, true)).toBe(TRAINING_WATER_BONUS_ML);
    expect(waterBonusMl(on, false)).toBe(0);
    expect(waterBonusMl(off, true)).toBe(0);
    expect(effectiveWaterGoalMl(2450, on, true)).toBe(2950);
    expect(effectiveWaterGoalMl(2450, on, false)).toBe(2450);
  });
  it('treinou hoje: pela marca do fim do treino ou pelas calorias salvas', () => {
    expect(trainedOn('2026-10-01')).toBe(false);
    markTrained('2026-10-01');
    expect(trainedOn('2026-10-01')).toBe(true);
    saveWorkoutKcal('2026-10-02', 300);
    expect(trainedOn('2026-10-02')).toBe(true);
    expect(trainedOn('2026-10-03')).toBe(false);
  });
});

describe('volume livre', () => {
  it('aceita de 50 a 3000 ml, inteiro', () => {
    expect(cleanAmountMl('650')).toEqual({ value: 650 });
    expect(cleanAmountMl('650,4')).toEqual({ value: 650 });
    expect(cleanAmountMl(' 50 ')).toEqual({ value: 50 });
    for (const bad of ['', 'abc', '49', '3001', '-5', null]) expect(cleanAmountMl(bad)).toEqual({ error: 'range' });
  });
});

describe('bebidas e cafeína', () => {
  it('chá e café somam cafeína; água, coco e isotônico não; álcool não existe na lista', () => {
    expect(caffeineMg('cafe', 200)).toBe(80);
    expect(caffeineMg('cha', 200)).toBe(24);
    expect(caffeineMg('agua', 500)).toBe(0);
    expect(caffeineMg('xyz', 500)).toBe(0);
    expect(BEVERAGES.map(b => b.key)).toEqual(['agua', 'coco', 'isotonico', 'cha', 'cafe']);
  });
  it('o total do dia soma, desfaz e nunca fica negativo', () => {
    expect(addCaffeine('2026-10-01', 80)).toBe(80);
    expect(addCaffeine('2026-10-01', 40)).toBe(120);
    expect(addCaffeine('2026-10-01', 0)).toBe(120);
    expect(removeCaffeine('2026-10-01', 40)).toBe(80);
    expect(removeCaffeine('2026-10-01', 500)).toBe(0);
    expect(readCaffeine('2026-10-09')).toBe(0);
  });
});

describe('dia anterior', () => {
  it('13 datas, de ontem para trás', () => {
    const d = pastWaterDates('2026-03-02');
    expect(d).toHaveLength(13);
    expect(d[0]).toBe('2026-03-01');
    expect(d[1]).toBe('2026-02-28');
    expect(d[12]).toBe('2026-02-17');
  });
});

describe('janela e ritmo dos lembretes', () => {
  it('sem janela: os 7 horários; com janela, só os de dentro', () => {
    expect(waterTimesFor({})).toEqual(WATER_REMINDER_TIMES);
    expect(waterTimesFor({ from: 10, to: 18 })).toEqual(['11:00', '13:00', '15:00', '17:00']);
    expect(waterTimesFor({ from: 11 })).toHaveLength(6);
    expect(waterTimesFor({ to: 9 })).toEqual(['09:00']);
  });
  it('fração esperada cresce das 8h às 21h', () => {
    expect(expectedWaterFraction('08:00')).toBe(0);
    expect(expectedWaterFraction('21:00')).toBe(1);
    expect(expectedWaterFraction('14:30')).toBeCloseTo(0.5, 2);
  });
  it('só lembra abaixo da meta; com "atrás do ritmo", só se estiver mesmo atrás', () => {
    expect(shouldRemindWater('13:00', 100, 3000, {})).toBe(true);
    expect(shouldRemindWater('13:00', 3000, 3000, {})).toBe(false);
    expect(shouldRemindWater('13:00', 2000, 3000, { onlyBehind: true })).toBe(false);
    expect(shouldRemindWater('13:00', 500, 3000, { onlyBehind: true })).toBe(true);
    expect(shouldRemindWater('13:00', 100, 3000, { from: 14 })).toBe(false);
    expect(shouldRemindWater('12:00', 100, 3000, {})).toBe(false);
  });
  it('o servidor (Deno) e o app decidem igual, em toda combinação', () => {
    const metas = [{}, { waterFrom: 10, waterTo: 18 }, { waterOnlyBehind: true }, { waterFrom: 12, waterOnlyBehind: true }, { waterFrom: 20, waterTo: 8 }, { waterTo: 15 }];
    for (const meta of metas) {
      const appPrefs = readWaterPrefs(meta);
      const srvPrefs = server.readWaterPrefs(meta);
      expect(srvPrefs).toEqual({ from: appPrefs.from, to: appPrefs.to, onlyBehind: appPrefs.onlyBehind });
      expect(server.waterTimesFor(srvPrefs)).toEqual(waterTimesFor(appPrefs));
      for (const time of ['08:00', ...WATER_REMINDER_TIMES, '22:00']) {
        for (const cur of [0, 500, 1200, 2500, 3000]) {
          expect(server.shouldRemindWater(time, cur, 3000, srvPrefs)).toBe(shouldRemindWater(time, cur, 3000, appPrefs));
        }
      }
    }
    expect(server.WATER_REMINDER_TIMES).toEqual(WATER_REMINDER_TIMES);
  });
});
