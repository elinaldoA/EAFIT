// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup, within } from '@testing-library/react';

const h = vi.hoisted(() => ({
  rides: [], error: false,
  save: vi.fn(), update: vi.fn(), del: vi.fn(), download: vi.fn(), friends: vi.fn(), goTo: vi.fn(),
  share: vi.fn(async () => 'shared'),
}));
const user = { id: 'u1', user_metadata: { peso: '70' } };
const toast = vi.fn();
vi.mock('../../context/useAuth', () => ({ useAuth: () => ({ user }) }));
vi.mock('../../context/useToast', () => ({ useToast: () => toast }));
vi.mock('../../hooks/useBackToClose', () => ({ useBackToClose: () => {} }));
vi.mock('../../hooks/usePermissionPrimer', () => ({ usePermissionPrimer: () => ({ ensure: async () => {}, primer: null }) }));
vi.mock('../../lib/appNav', () => ({ goTo: h.goTo }));
vi.mock('../corrida/RouteDrawing', () => ({ default: () => <div data-testid="mapa" /> }));
vi.mock('../corrida/PrivacyZones', () => ({ default: () => null }));
vi.mock('./rideShareCard', () => ({ renderRideCard: async () => new Blob(['x']), shareRideCard: (...a) => h.share(...a) }));
vi.mock('./useRides', () => ({ useRides: () => ({ rides: h.rides, error: h.error }) }));
vi.mock('./rides', async importOriginal => ({
  ...(await importOriginal()),
  saveRide: h.save, updateRide: h.update, deleteRide: h.del, downloadRideGpx: h.download, fetchRideFriendsWeek: h.friends,
}));

import BikeHomePage from './BikeHomePage';
import BikeHistoryPage from './BikeHistoryPage';
import BikeChallengesPage from './BikeChallengesPage';
import BikeRidePage from './BikeRidePage';
import RideFinish from './RideFinish';
import { pendingRides } from './pendingRides';
import { getLiveRide, setLiveRide, startRide, resetLiveRideCache } from './liveRide';
import { todayDate } from '../../data/treinoData';

const ride = (over = {}) => ({
  id: 'r1', client_id: 'c1', ride_date: todayDate(), started_at: new Date().toISOString(),
  duration_s: 3600, distance_m: 20000, max_speed_kmh: 41.5, elev_gain_m: 230, ride_type: 'estrada',
  title: 'Volta da represa', visibility: 'amigos', route: [[[1, 1, 0], [2, 2, 10]]], elev_profile: [],
  ...over,
});

beforeEach(() => {
  localStorage.clear();
  resetLiveRideCache();
  h.rides = [ride()];
  h.error = false;
  vi.clearAllMocks();
});
afterEach(() => cleanup());

describe('Início e Pedalar', () => {
  it('mostra o último pedal e leva para a aba Pedalar', () => {
    render(<BikeHomePage />);
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('25');
    expect(screen.getByTestId('mapa')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Iniciar pedal' }));
    expect(h.goTo).toHaveBeenCalledWith({ tab: 'pedalar' });
  });

  it('avisa quando a lista não carrega', () => {
    h.rides = null;
    h.error = true;
    render(<BikeHomePage />);
    expect(screen.getByRole('alert')).toBeTruthy();
  });

  it('inicia o pedal com o tipo escolhido', async () => {
    render(<BikeRidePage />);
    fireEvent.click(screen.getByRole('button', { name: 'Trilha' }));
    fireEvent.click(screen.getByRole('button', { name: 'Iniciar' }));
    await waitFor(() => expect(getLiveRide()?.type).toBe('trilha'));
    setLiveRide(null);
  });
});

describe('Você e o detalhe do pedal', () => {
  const open = () => {
    render(<BikeHistoryPage />);
    fireEvent.click(screen.getByRole('button', { name: /^Volta da represa/ }));
  };

  it('abre o pedal com os números e exporta o GPX', () => {
    open();
    expect(screen.getByRole('heading', { name: 'Volta da represa' })).toBeTruthy();
    expect(screen.getByText('230 m')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Exportar GPX' }));
    expect(h.download).toHaveBeenCalledWith(h.rides[0]);
    fireEvent.click(screen.getByRole('button', { name: '← Voltar aos pedais' }));
    expect(screen.getByRole('heading', { name: 'Você' })).toBeTruthy();
  });

  it('edita nome, tipo e quem vê', async () => {
    open();
    fireEvent.click(screen.getByRole('button', { name: 'Editar pedal' }));
    const form = screen.getByRole('form', { name: 'Editar pedal' });
    fireEvent.change(within(form).getByLabelText('Nome do pedal'), { target: { value: '  Serra  ' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Urbano' }));
    fireEvent.click(within(form).getByRole('checkbox'));
    fireEvent.click(within(form).getByRole('button', { name: 'Salvar alterações' }));
    await waitFor(() => expect(h.update).toHaveBeenCalledWith('u1', 'r1', { title: 'Serra', ride_type: 'urbano', visibility: 'privado' }));
    await waitFor(() => expect(screen.queryByRole('form')).toBeNull());
  });

  it('mantém o formulário quando salvar falha', async () => {
    h.update.mockRejectedValueOnce(new Error('rede'));
    vi.spyOn(console, 'error').mockImplementationOnce(() => {});
    open();
    fireEvent.click(screen.getByRole('button', { name: 'Editar pedal' }));
    fireEvent.click(screen.getByRole('button', { name: 'Salvar alterações' }));
    await waitFor(() => expect(screen.getByRole('alert')).toBeTruthy());
    expect(screen.getByRole('form', { name: 'Editar pedal' })).toBeTruthy();
  });

  it('apagar no detalhe volta para a lista e oferece desfazer', () => {
    open();
    fireEvent.click(screen.getByRole('button', { name: 'Apagar pedal' }));
    expect(screen.queryByRole('button', { name: /^Volta da represa/ })).toBeNull();
    expect(toast.mock.calls.at(-1)[2].action.label).toBe('Desfazer');
  });

  it('pedal sem percurso não oferece GPX', () => {
    h.rides = [ride({ route: [] })];
    open();
    expect(screen.queryByRole('button', { name: 'Exportar GPX' })).toBeNull();
    expect(screen.getByText('Este pedal não tem percurso para mostrar.')).toBeTruthy();
  });
});

describe('Desafios', () => {
  it('mostra as metas do mês e o ranking dos amigos', async () => {
    h.friends.mockResolvedValue([{ name: 'Ana', isMe: false, meters: 30000, rank: 1 }, { name: 'eu', isMe: true, meters: 20000, rank: 2 }]);
    render(<BikeChallengesPage />);
    expect(screen.getAllByRole('progressbar')).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: 'Amigos' }));
    await waitFor(() => expect(screen.getByText('1º Ana')).toBeTruthy());
    expect(screen.getByText('2º Você')).toBeTruthy();
  });
});

describe('Fim do pedal', () => {
  const finished = () => {
    const live = { ...startRide({ type: 'estrada' }, Date.now() - 600000), meters: 3000 };
    setLiveRide(live);
    render(<RideFinish ride={live} now={Date.now()} onBack={() => {}} />);
  };

  it('salva e encerra o pedal ao vivo', async () => {
    finished();
    fireEvent.click(screen.getByRole('button', { name: 'Salvar pedal' }));
    await waitFor(() => expect(getLiveRide()).toBeNull());
    expect(h.save.mock.calls[0][1]).toMatchObject({ distance_m: 3000, visibility: 'amigos' });
  });

  it('sem internet, o pedal vai para a fila de envio', async () => {
    h.save.mockRejectedValueOnce(new Error('rede'));
    vi.spyOn(console, 'error').mockImplementationOnce(() => {});
    finished();
    fireEvent.click(screen.getByRole('button', { name: 'Salvar pedal' }));
    await waitFor(() => expect(getLiveRide()).toBeNull());
    expect(pendingRides('u1')).toMatchObject([{ distance_m: 3000 }]);
  });

  it('sem GPS, salva a distância digitada', async () => {
    const live = startRide({ type: 'estrada' }, Date.now() - 600000);
    setLiveRide(live);
    render(<RideFinish ride={live} now={Date.now()} onBack={() => {}} />);
    fireEvent.change(screen.getByLabelText('Distância (km)'), { target: { value: '12,5' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar pedal' }));
    await waitFor(() => expect(h.save).toHaveBeenCalled());
    expect(h.save.mock.calls[0][1].distance_m).toBe(12500);
  });

  it('não deixa salvar distância impossível para o tempo', () => {
    const live = startRide({ type: 'estrada' }, Date.now() - 600000);
    setLiveRide(live);
    render(<RideFinish ride={live} now={Date.now()} onBack={() => {}} />);
    fireEvent.change(screen.getByLabelText('Distância (km)'), { target: { value: '500' } });
    expect(screen.getByText('Essa distância é alta demais para o tempo do pedal.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Salvar pedal' }).disabled).toBe(true);
  });

  it('se o servidor recusar, o pedal continua na tela', async () => {
    h.save.mockRejectedValueOnce(Object.assign(new Error('check'), { code: '23514' }));
    vi.spyOn(console, 'error').mockImplementationOnce(() => {});
    finished();
    fireEvent.click(screen.getByRole('button', { name: 'Salvar pedal' }));
    await waitFor(() => expect(screen.getByRole('alert')).toBeTruthy());
    expect(getLiveRide()).not.toBeNull();
  });

  it('descartar pede confirmação', () => {
    finished();
    fireEvent.click(screen.getByRole('button', { name: 'Descartar pedal' }));
    expect(getLiveRide()).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Descartar' }));
    expect(getLiveRide()).toBeNull();
  });
});
