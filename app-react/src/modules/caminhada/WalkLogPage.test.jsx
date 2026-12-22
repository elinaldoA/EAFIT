// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';

const h = vi.hoisted(() => ({ native: false, geo: false }));
vi.mock('../../lib/native', () => ({ isNative: () => h.native }));
vi.mock('../corrida/useGeoTracker', () => ({ geoSupported: () => h.geo }));
vi.mock('../../context/useAuth', () => ({ useAuth: () => ({ user: { id: 'u' } }) }));
vi.mock('../../context/useToast', () => ({ useToast: () => () => {} }));
vi.mock('../../lib/appNav', () => ({ goTo: vi.fn() }));
vi.mock('./useWalks', () => ({ useWalks: () => ({ walks: [] }) }));
vi.mock('./WalkRoutes', () => ({ default: () => null }));
vi.mock('./liveWalk', () => ({ setLiveWalk: vi.fn(), startWalk: vi.fn() }));

import WalkLogPage from './WalkLogPage';

beforeEach(() => { h.native = false; h.geo = false; });
afterEach(cleanup);

describe('WalkLogPage: aviso sem GPS', () => {
  it('web: fala em GPS no navegador', () => {
    render(<WalkLogPage />);
    expect(screen.getByText(/no navegador/)).toBeTruthy();
  });

  it('nativo: fala em GPS do aparelho, sem navegador', () => {
    h.native = true;
    render(<WalkLogPage />);
    const el = screen.getByText(/GPS do aparelho/);
    expect(el.textContent).not.toMatch(/navegador|site/);
  });
});
