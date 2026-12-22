// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';

const h = vi.hoisted(() => ({ native: false, geo: true, toast: vi.fn() }));
vi.mock('../../lib/native', () => ({ isNative: () => h.native }));
vi.mock('./useGeoTracker', () => ({ geoSupported: () => h.geo }));
vi.mock('../../context/useToast', () => ({ useToast: () => h.toast }));
vi.mock('../../context/useAuth', () => ({ useAuth: () => ({ user: { id: 'u', user_metadata: {} }, updateProfile: vi.fn() }) }));
vi.mock('../../lib/tracking', () => ({ trackEvent: vi.fn() }));

import PrivacyZones from './PrivacyZones';

async function tryAdd() {
  render(<PrivacyZones />);
  fireEvent.click(screen.getByRole('button', { name: /Criar zona/ }));
  fireEvent.click(screen.getByRole('button', { name: /Usar minha localização/ }));
}

beforeEach(() => { h.native = false; h.geo = true; h.toast.mockClear(); });
afterEach(cleanup);

describe('PrivacyZones: textos web x nativo', () => {
  it('sem GPS: web fala em navegador, nativo em GPS do aparelho', async () => {
    h.geo = false;
    await tryAdd();
    expect(h.toast).toHaveBeenLastCalledWith(expect.stringContaining('navegador'));
    cleanup();
    h.native = true;
    await tryAdd();
    const msg = h.toast.mock.calls.at(-1)[0];
    expect(msg).toContain('GPS do aparelho');
    expect(msg).not.toMatch(/navegador|site/);
  });

  it('localização negada: web orienta pelo navegador, nativo pelas configurações do aparelho/EAFIT', async () => {
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: { getCurrentPosition: (_ok, fail) => fail({ code: 1 }) },
    });
    await tryAdd();
    await waitFor(() => expect(h.toast).toHaveBeenCalledWith(expect.stringContaining('navegador')));
    cleanup();
    h.toast.mockClear();
    h.native = true;
    await tryAdd();
    await waitFor(() => expect(h.toast).toHaveBeenCalled());
    const msg = h.toast.mock.calls.at(-1)[0];
    expect(msg).toContain('configurações do aparelho');
    expect(msg).toContain('EAFIT');
    expect(msg).not.toMatch(/navegador|site/);
  });
});
