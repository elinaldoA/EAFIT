// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';

const h = vi.hoisted(() => ({
  native: true,
  geo: { checkPermissions: vi.fn(), requestPermissions: vi.fn(), openSettings: vi.fn() },
  steps: { checkPermissions: vi.fn(), requestPermissions: vi.fn() },
}));
vi.mock('./native', () => ({ isNative: () => h.native }));
vi.mock('./nativeGeo', () => ({ BackgroundGeolocation: h.geo }));
vi.mock('./stepSensor', () => ({ StepSensor: h.steps }));

import { androidMajor, getPermissionState, primerItems, requestPermission, openAppSettings } from './permissionDevice';
import { markPrimerAnswered } from './permissionPrimer';

const ANDROID14 = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36';
const setUA = ua => Object.defineProperty(navigator, 'userAgent', { value: ua, configurable: true });

beforeEach(() => {
  localStorage.clear();
  h.native = true;
  setUA(ANDROID14);
  Object.values(h.geo).forEach(f => f.mockReset().mockResolvedValue({}));
  Object.values(h.steps).forEach(f => f.mockReset().mockResolvedValue({}));
});

describe('androidMajor', () => {
  it('lê a versão do Android no user agent', () => {
    expect(androidMajor('Mozilla/5.0 (Linux; Android 9; SM-G960F)')).toBe(9);
    expect(androidMajor(ANDROID14)).toBe(14);
    expect(androidMajor('Mozilla/5.0 (iPhone)')).toBeNull();
  });
});

describe('getPermissionState', () => {
  it('nativo: lê localização e atividade nos plugins', async () => {
    h.geo.checkPermissions.mockResolvedValue({ location: 'prompt' });
    h.steps.checkPermissions.mockResolvedValue({ activity: 'denied' });
    expect(await getPermissionState('location')).toBe('prompt');
    expect(await getPermissionState('activity')).toBe('denied');
  });

  it('Android 9 ou anterior não tem pedido de atividade', async () => {
    setUA('Mozilla/5.0 (Linux; Android 9; SM-G960F)');
    expect(await getPermissionState('activity')).toBe('granted');
    expect(h.steps.checkPermissions).not.toHaveBeenCalled();
  });

  it('falha do plugin vira sem suporte (nada a explicar)', async () => {
    h.geo.checkPermissions.mockRejectedValue(new Error('x'));
    expect(await getPermissionState('location')).toBe('unsupported');
  });

  it('navegador: atividade não tem pergunta; localização negada também não reabre', async () => {
    h.native = false;
    expect(await getPermissionState('activity')).toBe('unsupported');
    Object.defineProperty(navigator, 'geolocation', { value: {}, configurable: true });
    Object.defineProperty(navigator, 'permissions', { value: { query: vi.fn().mockResolvedValue({ state: 'denied' }) }, configurable: true });
    expect(await getPermissionState('location')).toBe('unsupported');
    navigator.permissions.query.mockResolvedValue({ state: 'prompt' });
    expect(await getPermissionState('location')).toBe('prompt');
  });
});

describe('primerItems', () => {
  it('lista só o que precisa de explicação, com o modo certo', async () => {
    h.geo.checkPermissions.mockResolvedValue({ location: 'prompt' });
    h.steps.checkPermissions.mockResolvedValue({ activity: 'denied' });
    expect(await primerItems(['location', 'activity'])).toEqual([
      { kind: 'location', mode: 'ask' }, { kind: 'activity', mode: 'settings' },
    ]);
  });

  it('já concedida ou já respondida: não lista', async () => {
    h.geo.checkPermissions.mockResolvedValue({ location: 'granted' });
    h.steps.checkPermissions.mockResolvedValue({ activity: 'prompt' });
    markPrimerAnswered('activity');
    expect(await primerItems(['location', 'activity'])).toEqual([]);
  });
});

describe('pedidos', () => {
  it('requestPermission chama o plugin do tipo certo', async () => {
    await requestPermission('location');
    await requestPermission('activity');
    expect(h.geo.requestPermissions).toHaveBeenCalledTimes(1);
    expect(h.steps.requestPermissions).toHaveBeenCalledTimes(1);
  });

  it('openAppSettings abre as configurações do app', async () => {
    await openAppSettings();
    expect(h.geo.openSettings).toHaveBeenCalled();
  });
});
