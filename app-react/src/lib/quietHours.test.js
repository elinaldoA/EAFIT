import { describe, it, expect } from 'vitest';
import { readQuiet, isQuietHour, isQuietAt, hourOfTime } from './quietHours';
import * as server from '../../../supabase/functions/_shared/quietHours.ts';

describe('horário silencioso', () => {
  it('sem faixa, ou faixa torta, nada é silenciado', () => {
    expect(readQuiet({})).toBeNull();
    expect(readQuiet(undefined)).toBeNull();
    expect(readQuiet({ quietFrom: 22 })).toBeNull();
    expect(readQuiet({ quietFrom: 8, quietTo: 8 })).toBeNull();
    expect(readQuiet({ quietFrom: 24, quietTo: 3 })).toBeNull();
    expect(readQuiet({ quietFrom: -1, quietTo: 3 })).toBeNull();
    expect(readQuiet({ quietFrom: 2.5, quietTo: 3 })).toBeNull();
    expect(readQuiet({ quietFrom: '', quietTo: 3 })).toBeNull();
    expect(isQuietHour(null, 3)).toBe(false);
  });
  it('lê números guardados como texto', () => {
    expect(readQuiet({ quietFrom: '22', quietTo: '7' })).toEqual({ from: 22, to: 7 });
  });
  it('atravessa a meia-noite e a hora final libera', () => {
    const q = readQuiet({ quietFrom: 22, quietTo: 7 });
    for (const h of [22, 23, 0, 3, 6]) expect(isQuietHour(q, h), String(h)).toBe(true);
    for (const h of [7, 8, 12, 21]) expect(isQuietHour(q, h), String(h)).toBe(false);
  });
  it('faixa no mesmo dia', () => {
    const q = readQuiet({ quietFrom: 13, quietTo: 15 });
    expect([12, 13, 14, 15].map(h => isQuietHour(q, h))).toEqual([false, true, true, false]);
  });
  it('por horário "HH:MM"', () => {
    expect(hourOfTime('09:30')).toBe(9);
    expect(isQuietAt({ quietFrom: 22, quietTo: 10 }, '09:00')).toBe(true);
    expect(isQuietAt({ quietFrom: 22, quietTo: 9 }, '09:00')).toBe(false);
    expect(isQuietAt({}, '03:00')).toBe(false);
  });
  it('o servidor (Deno) e o app decidem igual, em toda faixa e hora', () => {
    const values = [undefined, '', 0, 1, 7, 8, 13, 15, 22, 23, 24, -1, 'x'];
    for (const quietFrom of values) {
      for (const quietTo of values) {
        const meta = { quietFrom, quietTo };
        expect(server.readQuiet(meta)).toEqual(readQuiet(meta));
        for (let h = 0; h < 24; h++) expect(server.isQuietHour(server.readQuiet(meta), h)).toBe(isQuietHour(readQuiet(meta), h));
      }
    }
  });
});
