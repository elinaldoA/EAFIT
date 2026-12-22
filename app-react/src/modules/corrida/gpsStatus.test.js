import { describe, it, expect, vi, beforeEach } from 'vitest';

let native = false;
vi.mock('../../lib/native', () => ({ isNative: () => native }));

import { gpsStatusText } from './gpsStatus';

describe('gpsStatusText', () => {
  beforeEach(() => { native = false; });

  it('web: orienta pelo navegador', () => {
    expect(gpsStatusText('denied')).toContain('navegador');
    expect(gpsStatusText('approx', 80)).toContain('este site');
    expect(gpsStatusText('unsupported')).toContain('navegador');
  });

  it('nativo: orienta pelas configurações do aparelho, sem navegador/site', () => {
    native = true;
    for (const [st, acc] of [['denied'], ['approx', 80], ['unsupported']]) {
      const txt = gpsStatusText(st, acc);
      expect(txt).toContain('aparelho');
      expect(txt).not.toMatch(/navegador|site/);
    }
    expect(gpsStatusText('denied')).toContain('EAFIT');
  });

  it('mantém a API: status desconhecido vira vazio e tracking interpola', () => {
    expect(gpsStatusText('x')).toBe('');
    expect(gpsStatusText('tracking', 12)).toContain('12');
  });
});
