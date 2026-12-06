// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { isInAppBrowser, externalAppUrl, chromeIntentUrl } from './inAppBrowser';

const CHROME = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0 Mobile Safari/537.36';
const SAFARI = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const win = { location: { origin: 'https://eafit.com.br', pathname: '/app/' } };

beforeEach(() => localStorage.clear());

describe('navegador interno', () => {
  it('reconhece Instagram, Facebook, TikTok e WebView do Android', () => {
    for (const ua of [
      `${CHROME} Instagram 400.0.0 Android`,
      `${SAFARI} [FBAN/FBIOS;FBAV/500.0]`,
      `${CHROME} musical_ly_2023 BytedanceWebview/d8a21c6`,
      'Mozilla/5.0 (Linux; Android 14; SM-A15; wv) AppleWebKit/537.36 Version/4.0 Chrome/142.0 Mobile Safari/537.36',
    ]) expect(isInAppBrowser(ua)).toBe(true);
  });

  it('Chrome e Safari comuns passam direto', () => {
    expect(isInAppBrowser(CHROME)).toBe(false);
    expect(isInAppBrowser(SAFARI)).toBe(false);
  });

  it('o link para abrir fora leva indicação e origem guardadas', () => {
    localStorage.setItem('eafit_ref', JSON.stringify({ code: 'ana10', source: 'instagram', at: Date.now() }));
    const url = new URL(externalAppUrl(win));
    expect(url.origin + url.pathname).toBe('https://eafit.com.br/app/');
    expect(url.searchParams.get('ref')?.toLowerCase()).toBe('ana10');
    expect(url.searchParams.get('utm_source')).toBe('instagram');
  });

  it('sem nada guardado, o link é só o endereço do app', () => {
    expect(externalAppUrl(win)).toBe('https://eafit.com.br/app/');
  });

  it('monta o intent do Chrome', () => {
    expect(chromeIntentUrl('https://eafit.com.br/app/?ref=a')).toBe('intent://eafit.com.br/app/?ref=a#Intent;scheme=https;package=com.android.chrome;end');
  });
});
