// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act, cleanup } from '@testing-library/react';
import LiveWalkHost from './LiveWalkHost';
import { setLiveWalk, startWalk, resetLiveWalkCache } from './liveWalk';

vi.mock('../../context/useAuth', () => ({ useAuth: () => ({ user: { id: 'u' } }) }));
vi.mock('../../context/useToast', () => ({ useToast: () => () => {} }));
vi.mock('../../hooks/useBackToClose', () => ({ useBackToClose: () => {} }));
vi.mock('../../hooks/useWakeLock', () => ({ useWakeLock: () => {} }));
vi.mock('../corrida/useKeepAliveAudio', () => ({ useKeepAliveAudio: () => {} }));
vi.mock('../corrida/useGeoTracker', () => ({ useGeoTracker: () => ({ status: 'idle', accuracy: null }), geoSupported: () => false }));
vi.mock('../corrida/useStepCounter', () => ({ useStepCounter: () => 0 }));
vi.mock('./useStepSensor', () => ({ useStepSensor: () => {} }));
vi.mock('./useWalkAnnouncements', () => ({ useWalkAnnouncements: () => {} }));
vi.mock('../corrida/useLiveShare', () => ({ useLiveShareSync: () => {} }));
vi.mock('../corrida/LiveShareCard', () => ({ default: () => null }));
vi.mock('./WalkFinish', () => ({
  default: () => <button type="button" onClick={() => setLiveWalk(null)}>descartar</button>,
  WalkSaved: () => null,
}));

describe('LiveWalkHost', () => {
  beforeEach(() => { localStorage.clear(); resetLiveWalkCache(); });
  afterEach(cleanup);

  it('depois de descartar, a próxima caminhada abre na tela ao vivo, não na de fim', () => {
    setLiveWalk(startWalk());
    render(<LiveWalkHost />);
    fireEvent.click(screen.getByText('⏹ Parar'));
    fireEvent.click(screen.getByText('descartar'));
    act(() => { setLiveWalk(startWalk()); });
    expect(screen.queryByText('descartar')).toBeNull();
    expect(screen.getByText('⏹ Parar')).toBeTruthy();
  });
});
