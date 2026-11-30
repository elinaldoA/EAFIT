import { describe, it, expect } from 'vitest';
import { MICRO_KEYS, scaleMicros, cleanMicros, dayMicronutrients, microGoals } from './micronutrients';
import { TACO_MICROS, microsOf } from '../data/tacoMicros';
import { TACO_FOODS } from '../data/tacoFoods';
import { portionOf } from '../data/foodDatabase';
import { diaryCsv } from './nutritionExport';
import { entryFromRow } from './nutritionEntries';
import { portionFood } from './nutritionCoach';
import { buildSavedMeal } from './savedMeals';

describe('dados da TACO', () => {
  it('toda linha tem uma posição por nutriente e só números não negativos ou null', () => {
    for (const [name, row] of Object.entries(TACO_MICROS)) {
      expect(row, name).toHaveLength(MICRO_KEYS.length);
      for (const v of row) expect(v === null || (Number.isFinite(v) && v >= 0), name).toBe(true);
    }
  });
  it('todo nome existe na lista de alimentos do app', () => {
    const names = new Set(TACO_FOODS.map(f => f.name));
    for (const name of Object.keys(TACO_MICROS)) expect(names.has(name), name).toBe(true);
  });
  it('cobre quase toda a tabela e confere valores conhecidos', () => {
    expect(Object.keys(TACO_MICROS).length).toBeGreaterThan(550);
    expect(microsOf('Arroz, integral, cozido')).toMatchObject({ ca: 5, fe: 0.3, mg: 59, k: 75, zn: 0.7, p: 106 });
    expect(microsOf('Banana, prata, crua')).toMatchObject({ k: 358, c: 21.6 });
    expect(microsOf('Alimento que não existe')).toBeUndefined();
  });
  it('alimentos TACO trazem micros por 100 g', () => {
    expect(TACO_FOODS.find(f => f.name === 'Arroz, integral, cozido').micros.mg).toBe(59);
  });
});

describe('portionOf', () => {
  it('escala os micronutrientes pela porção', () => {
    const food = TACO_FOODS.find(f => f.name === 'Arroz, integral, cozido');
    expect(portionOf(food, 200).micros).toMatchObject({ ca: 10, mg: 118, fe: 0.6 });
    expect(portionOf({ ...food, micros: undefined }, 100).micros).toBeUndefined();
  });
});

describe('scaleMicros / cleanMicros', () => {
  it('escala e ignora chaves desconhecidas', () => {
    expect(scaleMicros({ ca: 10, x: 5 }, 1.5)).toEqual({ ca: 15 });
    expect(scaleMicros(null, 2)).toBeUndefined();
    expect(scaleMicros({}, 2)).toBeUndefined();
  });
  it('descarta lixo e arredonda', () => {
    expect(cleanMicros({ ca: '12.34', fe: -1, mg: 'a', k: null, zn: 0 })).toEqual({ ca: 12.3, zn: 0 });
    expect(cleanMicros('x')).toBeNull();
    expect(cleanMicros({ ca: 9e9 })).toEqual({ ca: 100000 });
  });
});

describe('dayMicronutrients', () => {
  it('soma só quem traz o dado e conta a cobertura', () => {
    const r = dayMicronutrients([{ micros: { ca: 100, fe: 1 } }, { micros: { ca: 50.5 } }, { label: 'atalho' }]);
    expect(r).toEqual({ totals: { ca: 150.5, fe: 1 }, covered: 2, count: 3 });
  });
  it('sem nenhum registro com dado: null', () => {
    expect(dayMicronutrients([{}, { micros: {} }])).toBeNull();
    expect(dayMicronutrients([])).toBeNull();
  });
});

describe('microGoals', () => {
  it('varia por sexo e idade; sem sexo não há meta', () => {
    expect(microGoals('F', 30).fe).toBe(18);
    expect(microGoals('F', 60).fe).toBe(8);
    expect(microGoals('M', 25).mg).toBe(400);
    expect(microGoals('M', 40).zn).toBe(11);
    expect(microGoals('', 30)).toBeNull();
    expect(microGoals('F', '').c).toBe(75);
  });
});

describe('o caminho do diário', () => {
  it('linha do banco ↔ registro da tela, e porções somam', () => {
    expect(entryFromRow({ id: 'a', meal: 'cafe', name: 'x', micros: { ca: 5, bad: 1 } }).micros).toEqual({ ca: 5 });
    expect(entryFromRow({ id: 'a', meal: 'cafe', name: 'x', micros: null }).micros).toBeUndefined();
    expect(portionFood({ n: 2, food: { label: 'Ovo', g: 6, kcal: 70, micros: { fe: 0.6 } } }).micros).toEqual({ fe: 1.2 });
  });
  it('minha refeição guarda os micros do alimento', () => {
    const r = buildSavedMeal('Meu café', [{ id: '1', meal: 'cafe', label: 'Ovo', g: 6, kcal: 70, micros: { fe: 0.6, z: 3 } }], []);
    expect(r.meal.items[0].micros).toEqual({ fe: 0.6 });
  });
  it('o CSV do diário ganha uma coluna por nutriente', () => {
    const csv = diaryCsv([{ log_date: '2026-10-01', meal: 'almoco', name: 'Arroz', kcal: 120, protein_g: 3, carbs_g: 25, fat_g: 1, micros: { ca: 5, fe: 0.3 } }]);
    const [head, row] = csv.replace(/^﻿/, '').split('\r\n');
    expect(head).toContain('Cálcio (mg)');
    expect(head).toContain('Vitamina A (µg)');
    expect(row.split(';').length).toBe(head.split(';').length);
    expect(row).toContain('5');
  });
});
