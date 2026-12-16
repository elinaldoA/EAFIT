import { describe, it, expect } from 'vitest';
import { dayTotals, walkStreak, bestStreak, weekTrail, evolution, editedWalk } from './walks';
import { kmText, timeText } from './useWalkAnnouncements';
import { shareUrl } from '../corrida/liveShare';

const walk = (date, steps, min = 10) => ({ walk_date: date, steps, duration_s: min * 60, distance_m: 0 });

describe('passos do dia inteiro', () => {
  const walks = [walk('2026-12-15', 3000), walk('2026-12-16', 9500)];

  it('vale o maior entre o celular e as caminhadas, nunca a soma', () => {
    const t = dayTotals(walks, { '2026-12-15': 8200, '2026-12-16': 7000 });
    expect(t.get('2026-12-15').steps).toBe(8200);
    expect(t.get('2026-12-16').steps).toBe(9500);
  });

  it('dia sem caminhada gravada entra com os passos do celular', () => {
    expect(dayTotals([], { '2026-12-14': 4000 }).get('2026-12-14')).toEqual({ min: 0, steps: 4000, meters: 0, count: 0 });
  });

  it('a meta batida pelo celular conta na sequência, na trilha e na evolução', () => {
    const device = { '2026-12-14': 10000, '2026-12-15': 8200 };
    expect(walkStreak(walks, '2026-12-16', 8000, new Set())).toBe(1);
    expect(walkStreak(walks, '2026-12-16', 8000, new Set(), device)).toBe(3);
    expect(bestStreak(walks, 8000, new Set(), device)).toBe(3);
    expect(weekTrail(walks, '2026-12-16', 8000, new Set(), device)[0].state).toBe('done');
    expect(evolution(walks, '2026-12-16', device).avg).toBeGreaterThan(evolution(walks, '2026-12-16').avg);
  });
});

describe('editar caminhada', () => {
  const saved = { id: 'a', walk_date: '2026-12-10', duration_s: 1837, distance_m: 2500, steps: 3300, source: 'ao_vivo' };
  const form = { date: '2026-12-10', minutes: '31', km: '2,5', steps: '3300', notes: '', visibility: 'amigos' };

  it('sem mexer nos minutos, mantém os segundos medidos', () => {
    expect(editedWalk(saved, form).patch.duration_s).toBe(1837);
    expect(editedWalk(saved, { ...form, minutes: '40' }).patch.duration_s).toBe(2400);
  });

  it('não toca em percurso, origem nem id', () => {
    expect(Object.keys(editedWalk(saved, form).patch).sort()).toEqual(['distance_m', 'duration_s', 'notes', 'steps', 'visibility', 'walk_date']);
  });

  it('passos em branco voltam a ser estimados e a visibilidade é respeitada', () => {
    const { patch } = editedWalk(saved, { ...form, steps: '', visibility: 'privado' });
    expect(patch.steps).toBeNull();
    expect(patch.visibility).toBe('privado');
  });

  it('usa a mesma validação do registro à mão', () => {
    expect(editedWalk(saved, { ...form, minutes: '0' }).error).toBeTruthy();
    expect(editedWalk(saved, { ...form, km: '999' }).error).toBeTruthy();
  });
});

describe('voz e acompanhar ao vivo', () => {
  it('monta as frases de km e de tempo', () => {
    expect(kmText(2, 1440)).toMatch(/2 quilômetros\. 24 minutos de caminhada\./);
    expect(timeText(10, 1100)).toMatch(/10 minutos de caminhada, 1100 passos\./);
  });

  it('o link da caminhada abre a página com os textos de caminhada', () => {
    expect(shareUrl('abc', 'walk')).toMatch(/vivo\.html\?m=walk#abc$/);
    expect(shareUrl('abc')).toMatch(/vivo\.html#abc$/);
  });
});
