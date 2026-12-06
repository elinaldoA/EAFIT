// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import { takeOAuthError } from './oauthError';

const fakeWin = href => ({ location: { href }, history: { state: null, replaceState: vi.fn() } });

describe('takeOAuthError', () => {
  it('lê o erro no endereço e no fragmento, e limpa a barra', () => {
    const win = fakeWin('https://eafit.com.br/app/?ref=a&error=access_denied#error=access_denied&error_description=x');
    expect(takeOAuthError(win)).toEqual({ code: 'access_denied' });
    expect(win.history.replaceState).toHaveBeenCalledWith(null, '', '/app/?ref=a');
  });

  it('prefere o error_code', () => {
    expect(takeOAuthError(fakeWin('https://eafit.com.br/app/#error=access_denied&error_code=otp_expired'))).toEqual({ code: 'otp_expired' });
  });

  it('sem erro, não mexe no endereço', () => {
    const win = fakeWin('https://eafit.com.br/app/#access_token=x');
    expect(takeOAuthError(win)).toBeNull();
    expect(win.history.replaceState).not.toHaveBeenCalled();
  });
});
