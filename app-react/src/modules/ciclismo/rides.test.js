import { describe, it, expect } from 'vitest';
import { weekSummary, inPeriod, totals, records, estimateKcal, ridePatch, rideGpx, rideGpxFilename,
} from './rides';

const ride = (ride_date, distance_m, duration_s = 3600, elev_gain_m = 0) => ({ ride_date, distance_m, duration_s, elev_gain_m });

describe('contas do EAFIT Bike', () => {
  // 2026-12-23 é quarta-feira.
  const list = [ride('2026-12-23', 20000, 3600, 100), ride('2026-12-21', 30000, 4000, 250), ride('2026-12-20', 10000), ride('2026-11-30', 50000), ride('2025-12-23', 1000)];

  it('soma a semana de segunda a domingo contra a meta', () => {
    const week = weekSummary(list, '2026-12-23', 80);
    expect(week.meters).toBe(50000);
    expect(week.days).toEqual([30000, 0, 20000, 0, 0, 0, 0]);
    expect(week.pct).toBe(63);
  });

  it('separa mês e ano', () => {
    expect(totals(inPeriod(list, 'mes', '2026-12-23')).meters).toBe(60000);
    expect(totals(inPeriod(list, 'ano', '2026-12-23')).meters).toBe(110000);
  });

  it('pedal curto não vira recorde de média', () => {
    const best = records([ride('2026-12-23', 1000, 60), ride('2026-12-22', 20000, 3600, 300)]);
    expect(best).toEqual({ meters: 20000, avgKmh: 20, gain: 300 });
  });

  it('estima calorias só com peso válido', () => {
    expect(estimateKcal(20000, 3600, '70')).toBe(560); // 20 km/h → MET 8
    expect(estimateKcal(20000, 3600, '')).toBeNull();
    expect(estimateKcal(0, 3600, '70')).toBeNull();
  });
});

describe('editar e exportar', () => {
  const saved = { started_at: '2026-12-20T09:00:00.000Z', ride_date: '2026-12-20', ride_type: 'estrada', title: null, route: [[[100000, 200000, 0], [100010, 200010, 5]]] };

  it('o ajuste só muda nome, tipo e quem vê, e nome vazio volta ao padrão', () => {
    const patch = ridePatch(saved, { title: '  ', type: 'voando', visibility: 'x' });
    expect(Object.keys(patch).sort()).toEqual(['ride_type', 'title', 'visibility']);
    expect(patch.title).toBeTruthy();
    expect(patch).toMatchObject({ ride_type: 'estrada', visibility: 'amigos' });
  });

  it('o GPX sai como ciclismo do EAFIT Bike', () => {
    const gpx = rideGpx(saved);
    expect(gpx).toContain('creator="EAFIT Bike"');
    expect(gpx).toContain('<type>cycling</type>');
    expect(gpx.match(/<trkpt /g)).toHaveLength(2);
    expect(rideGpxFilename(saved)).toBe('eafit-bike-2026-12-20.gpx');
  });
});
