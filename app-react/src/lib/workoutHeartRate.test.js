import { describe, it, expect, vi, beforeEach } from 'vitest';

const h = vi.hoisted(() => ({ native: true, state: 'on', samples: [] }));

vi.mock('@capgo/capacitor-health', () => ({
  Health: {
    isAvailable: () => Promise.resolve({ available: true }),
    checkAuthorization: () => Promise.resolve({ readAuthorized: h.state === 'on' ? ['heartRate'] : [] }),
    readSamples: vi.fn(() => Promise.resolve({ samples: h.samples })),
  },
}));
vi.mock('./native', () => ({ isNative: () => h.native }));

import { summarizeHeartRate, readWorkoutHeartRate } from './nativeHealth';
import { Health } from '@capgo/capacitor-health';

beforeEach(() => { h.native = true; h.state = 'on'; h.samples = []; Health.readSamples.mockClear(); });

describe('summarizeHeartRate', () => {
  it('média, máxima e mínima das amostras válidas', () => {
    expect(summarizeHeartRate([{ value: 100 }, { value: 120 }, { value: 140 }, { value: 160 }]))
      .toEqual({ avg: 130, max: 160, min: 100, samples: 4 });
  });
  it('descarta leituras impossíveis e exige amostras suficientes', () => {
    expect(summarizeHeartRate([{ value: 0 }, { value: 500 }, { value: 'x' }, { value: 120 }, { value: 130 }])).toBeNull();
    expect(summarizeHeartRate([])).toBeNull();
    expect(summarizeHeartRate(null)).toBeNull();
    expect(summarizeHeartRate([{ value: 0 }, { value: 100 }, { value: 110 }, { value: 120 }])).toMatchObject({ avg: 110, samples: 3 });
  });
});

describe('readWorkoutHeartRate', () => {
  it('lê o intervalo do treino no aparelho', async () => {
    h.samples = [{ value: 110 }, { value: 130 }, { value: 150 }];
    const start = new Date('2026-11-30T10:00:00Z');
    const end = new Date('2026-11-30T11:00:00Z');
    expect(await readWorkoutHeartRate(start, end)).toMatchObject({ avg: 130, max: 150 });
    expect(Health.readSamples).toHaveBeenCalledWith(expect.objectContaining({ dataType: 'heartRate', startDate: start.toISOString(), endDate: end.toISOString() }));
  });
  it('fora do app ou sem permissão não lê nada', async () => {
    h.native = false;
    expect(await readWorkoutHeartRate(new Date(), new Date())).toBeNull();
    h.native = true; h.state = 'off';
    expect(await readWorkoutHeartRate(new Date(), new Date())).toBeNull();
    expect(Health.readSamples).not.toHaveBeenCalled();
  });
});
