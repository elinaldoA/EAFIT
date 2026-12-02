import { describe, it, expect, vi, beforeEach } from 'vitest';

const rpc = vi.hoisted(() => vi.fn());
vi.mock('../../lib/supabase', () => ({ db: { rpc } }));

import { startShare, endShare, sendPosition, positionPayload, getShare, resetShareCache, shareUrl, SEND_EVERY_MS } from './liveShare';
import { liveStatus, toRoute } from '../../vivo/status';

const run = { id: 'r1', meters: 1234.6, activeMs: 60000, segmentStart: null, route: [[[-2350000, -4660000, 0]], [[-2350100, -4660100, 30]]] };
const running = { ...run, segmentStart: 1000 };

beforeEach(() => {
  localStorage.clear();
  resetShareCache();
  rpc.mockReset();
  rpc.mockImplementation(async name => ({ data: name === 'start_live_share' ? 'abc' : true, error: null }));
});

describe('positionPayload', () => {
  it('manda a última posição do percurso', () => {
    expect(positionPayload(running, 2000)).toEqual({ p_lat: -23.501, p_lon: -46.601, p_meters: 1235, p_elapsed_ms: 61000, p_paused: false });
  });

  it('pausa automática não conta como pausa', () => {
    expect(positionPayload(run).p_paused).toBe(true);
    expect(positionPayload({ ...run, autoPaused: true }).p_paused).toBe(false);
  });

  it('sem GPS ainda, vai sem posição', () => {
    expect(positionPayload({ ...running, route: [] }, 2000).p_lat).toBeNull();
  });
});

describe('transmissão', () => {
  it('começa, guarda o código e já manda a posição', async () => {
    await startShare(running);
    expect(getShare()).toEqual({ token: 'abc', runId: 'r1' });
    expect(rpc.mock.calls.map(c => c[0])).toEqual(['start_live_share', 'update_live_share']);
    expect(shareUrl('abc')).toBe('https://eafit.com.br/app/vivo.html#abc');
  });

  it('respeita o intervalo, mas manda a pausa na hora', async () => {
    await startShare(running);
    rpc.mockClear();
    const now = Date.now();
    await sendPosition(running, { now });
    expect(rpc).not.toHaveBeenCalled();
    await sendPosition(run, { now });
    expect(rpc).toHaveBeenCalledTimes(1);
    await sendPosition(run, { now: now + SEND_EVERY_MS + 1 });
    expect(rpc).toHaveBeenCalledTimes(2);
  });

  it('não manda a posição de outra corrida', async () => {
    await startShare(running);
    rpc.mockClear();
    await sendPosition({ ...running, id: 'r2' }, { force: true });
    expect(rpc).not.toHaveBeenCalled();
  });

  it('esquece o link que o servidor não conhece mais', async () => {
    await startShare(running);
    rpc.mockResolvedValue({ data: false, error: null });
    await sendPosition(running, { force: true });
    expect(getShare()).toBeNull();
  });

  it('sem rede, o encerramento fica pendente e vai depois', async () => {
    await startShare(running);
    rpc.mockResolvedValue({ data: null, error: new Error('offline') });
    await endShare();
    expect(getShare()).toMatchObject({ token: 'abc', ending: true });
    rpc.mockResolvedValue({ data: null, error: null });
    await endShare();
    expect(getShare()).toBeNull();
    expect(rpc).toHaveBeenLastCalledWith('finish_live_share', { p_token: 'abc' });
  });
});

describe('liveStatus', () => {
  const base = { lat: -23.5, lon: -46.6, trail: [], seenS: 10, stillS: 10, paused: false, finished: false };

  it('separa parado, sem sinal e pausado', () => {
    expect(liveStatus(null)).toBe('ended');
    expect(liveStatus(base)).toBe('moving');
    expect(liveStatus({ ...base, stillS: 301 })).toBe('still');
    expect(liveStatus({ ...base, stillS: 900, seenS: 200 })).toBe('nosignal');
    expect(liveStatus({ ...base, stillS: 900, paused: true })).toBe('paused');
    expect(liveStatus({ ...base, finished: true })).toBe('finished');
    expect(liveStatus({ ...base, lat: null, seenS: null })).toBe('waiting');
  });

  it('monta o percurso mesmo com um ponto só', () => {
    expect(toRoute(base)).toEqual([[[-2350000, -4660000], [-2350000, -4660000]]]);
    expect(toRoute({ trail: [], lat: null, lon: null })).toEqual([]);
  });
});
