// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';

const h = vi.hoisted(() => ({ save: vi.fn() }));
vi.mock('./walks', () => ({ saveWalk: h.save }));

import { saveWalkOrQueue, flushPendingWalks, pendingWalks } from './pendingWalks';

const walk = { client_id: 'w1', walk_date: '2027-01-01', duration_s: 600, distance_m: 800 };

beforeEach(() => { localStorage.clear(); h.save.mockReset(); });

describe('fila de caminhadas', () => {
  it('sem conexão guarda no aparelho e envia depois', async () => {
    h.save.mockRejectedValueOnce(new Error('Failed to fetch'));
    expect((await saveWalkOrQueue('u1', walk)).pending).toBe(true);
    expect(pendingWalks('u1')).toHaveLength(1);
    expect(pendingWalks('u2')).toHaveLength(0);

    h.save.mockResolvedValue(walk);
    expect(await flushPendingWalks('u1')).toBe(1);
    expect(pendingWalks('u1')).toHaveLength(0);
  });

  it('recusa do servidor não entra na fila', async () => {
    h.save.mockRejectedValue({ code: '23514' });
    await expect(saveWalkOrQueue('u1', walk)).rejects.toEqual({ code: '23514' });
    expect(pendingWalks('u1')).toHaveLength(0);
  });
});
