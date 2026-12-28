// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';

const h = vi.hoisted(() => ({ runs: vi.fn(), walks: vi.fn(), rides: vi.fn() }));
vi.mock('./runs', () => ({ applyZonesToRuns: h.runs, RUN_SAVED_EVENT: 'r' }));
vi.mock('../caminhada/walks', () => ({ applyZonesToWalks: h.walks, WALK_SAVED_EVENT: 'w' }));
vi.mock('../ciclismo/rides', () => ({ applyZonesToRides: h.rides, RIDE_SAVED_EVENT: 'b' }));
vi.mock('../ciclismo/pendingRides', () => ({ applyZonesToPendingRides: () => {} }));

import { applyZonesEverywhere } from './privacyApply';

beforeEach(() => { vi.resetAllMocks(); });

describe('applyZonesEverywhere', () => {
  it('soma os três esportes', async () => {
    h.runs.mockResolvedValue(1);
    h.walks.mockResolvedValue(2);
    h.rides.mockResolvedValue(3);
    expect(await applyZonesEverywhere('u', [])).toEqual({ changed: 6, failed: false });
  });

  it('uma falha não impede as outras e é avisada', async () => {
    vi.spyOn(console, 'error').mockImplementationOnce(() => {});
    h.runs.mockRejectedValue(new Error('rede'));
    h.walks.mockRejectedValue({ code: 'PGRST205' });
    h.rides.mockResolvedValue(1);
    expect(await applyZonesEverywhere('u', [])).toEqual({ changed: 1, failed: true });
  });
});
