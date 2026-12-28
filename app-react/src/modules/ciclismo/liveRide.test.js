// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { startRide, setRideDistance, currentSpeedKmh, addRideAltitude, finishRide, pauseRun, setLiveRide, getLiveRide, resetLiveRideCache, STALE_MS } from './liveRide';

const T0 = new Date('2026-12-23T07:12:00').getTime();

// Pedal a 10 m/s (36 km/h), uma leitura por segundo.
function ride(seconds) {
  let s = startRide({ type: 'trilha' }, T0);
  for (let i = 1; i <= seconds; i++) s = setRideDistance(s, i * 10, T0 + i * 1000);
  return s;
}

describe('pedal ao vivo', () => {
  it('calcula a velocidade atual e a máxima', () => {
    const s = ride(30);
    expect(currentSpeedKmh(s, T0 + 30000)).toBeCloseTo(36, 0);
    expect(s.maxKmh).toBeCloseTo(36, 0);
  });

  it('sem leitura nova ou pausado, a velocidade é zero', () => {
    const s = ride(30);
    expect(currentSpeedKmh(s, T0 + 45000)).toBe(0);
    expect(currentSpeedKmh(pauseRun(s, T0 + 31000), T0 + 31000)).toBe(0);
  });

  it('um salto isolado depois de um buraco não vira máxima', () => {
    const s = setRideDistance(ride(10), 600, T0 + 60000);
    expect(s.maxKmh).toBeCloseTo(36, 0);
  });

  it('falha de sinal não infla a velocidade atual nem a máxima', () => {
    // 30 s sem leitura a 5,5 m/s, depois volta uma leitura por segundo.
    let s = ride(10);
    s = setRideDistance(s, 265, T0 + 40000);
    expect(currentSpeedKmh(s, T0 + 40000)).toBe(0);
    for (let i = 1; i <= 10; i++) {
      s = setRideDistance(s, 265 + i * 10, T0 + (40 + i) * 1000);
      expect(currentSpeedKmh(s, T0 + (40 + i) * 1000)).toBeLessThan(37);
    }
    expect(s.maxKmh).toBeCloseTo(36, 0);
  });

  it('pedal esperando salvar não expira', () => {
    const later = Date.now() - STALE_MS - 60000;
    for (const s of [pauseRun(startRide({}, later), later), { ...startRide({}, later), meters: 500 }]) {
      localStorage.setItem('eafit_live_ride', JSON.stringify(s));
      resetLiveRideCache();
      expect(getLiveRide()?.id).toBe(s.id);
    }
    localStorage.setItem('eafit_live_ride', JSON.stringify(startRide({}, later)));
    resetLiveRideCache();
    expect(getLiveRide()).toBeNull();
    setLiveRide(null);
  });

  it('guarda um ponto de altitude a cada 100 m', () => {
    let s = startRide({}, T0);
    for (let i = 1; i <= 30; i++) s = addRideAltitude(setRideDistance(s, i * 10, T0 + i * 1000), 500, 5);
    expect(s.profile.map(p => p[0])).toEqual([10, 110, 210]);
  });

  it('monta a linha para salvar', () => {
    const row = finishRide(ride(30), { now: T0 + 30000, title: '  ', visibility: 'x' });
    expect(row).toMatchObject({
      ride_date: '2026-12-23', duration_s: 30, distance_m: 300, ride_type: 'trilha', title: 'Pedal da manhã', visibility: 'amigos', elev_gain_m: null,
    });
  });
});
