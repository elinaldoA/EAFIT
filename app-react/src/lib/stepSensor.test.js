// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';

const plugin = vi.hoisted(() => ({ start: vi.fn(), checkPermissions: vi.fn() }));
vi.mock('@capacitor/core', () => ({ registerPlugin: () => plugin, Capacitor: { isNativePlatform: () => true } }));

import { startStepSensor } from './stepSensor';
import { markPrimerAnswered } from './permissionPrimer';

beforeEach(() => {
  localStorage.clear();
  plugin.start.mockReset().mockResolvedValue({ started: true });
  plugin.checkPermissions.mockReset().mockResolvedValue({ activity: 'prompt' });
});

describe('startStepSensor', () => {
  it('sem resposta anterior: liga (o sensor pede a permissão se faltar)', async () => {
    expect(await startStepSensor()).toBe(true);
    expect(plugin.start).toHaveBeenCalled();
  });

  it('depois de "Agora não" ou de uma negativa: não reabre o pedido do sistema', async () => {
    markPrimerAnswered('activity');
    expect(await startStepSensor()).toBe(false);
    expect(plugin.start).not.toHaveBeenCalled();
  });

  it('respondida e concedida: liga normalmente', async () => {
    markPrimerAnswered('activity');
    plugin.checkPermissions.mockResolvedValue({ activity: 'granted' });
    expect(await startStepSensor()).toBe(true);
  });
});
