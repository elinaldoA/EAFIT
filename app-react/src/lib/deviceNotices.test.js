// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const h = vi.hoisted(() => ({ native: true, order: [] }));
vi.mock('./native', () => ({ isNative: () => h.native }));
vi.mock('@capacitor/local-notifications', () => ({
  LocalNotifications: {
    getPending: vi.fn(async () => ({ notifications: [{ id: 9300 }, { id: 9700 }] })),
    cancel: vi.fn(async () => { h.order.push('cancel'); }),
    removeAllDeliveredNotifications: vi.fn(async () => { h.order.push('delivered'); }),
  },
}));
vi.mock('./nativePush', () => ({ unregisterNativePush: vi.fn(async () => { h.order.push('fcm'); }) }));
vi.mock('./pushSubscriptions', () => ({ releaseBrowserPush: vi.fn(async () => { h.order.push('web'); }) }));

import { LocalNotifications } from '@capacitor/local-notifications';
import { unregisterNativePush } from './nativePush';
import { releaseDeviceNotices } from './deviceNotices';

beforeEach(() => { vi.clearAllMocks(); h.native = true; h.order = []; });
afterEach(() => vi.useRealTimers());

describe('releaseDeviceNotices', () => {
  it('no app cancela todos os lembretes, limpa a barra e tira o token', async () => {
    await releaseDeviceNotices();
    expect(LocalNotifications.cancel).toHaveBeenCalledWith({ notifications: [{ id: 9300 }, { id: 9700 }] });
    expect(h.order).toEqual(['cancel', 'delivered', 'fcm']);
  });

  it('falha no plugin não impede a retirada do token', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    LocalNotifications.getPending.mockRejectedValueOnce(new Error('sem plugin'));
    await releaseDeviceNotices();
    expect(unregisterNativePush).toHaveBeenCalled();
  });

  it('no navegador só desfaz a inscrição de push', async () => {
    h.native = false;
    await releaseDeviceNotices();
    expect(h.order).toEqual(['web']);
  });

  it('não segura a saída se a rede não responder', async () => {
    vi.useFakeTimers();
    unregisterNativePush.mockReturnValueOnce(new Promise(() => {}));
    const done = releaseDeviceNotices();
    await vi.advanceTimersByTimeAsync(4000);
    await expect(done).resolves.toBeUndefined();
  });
});
