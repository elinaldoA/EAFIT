// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';

const h = vi.hoisted(() => ({
  items: [],
  request: vi.fn(),
  settings: vi.fn(),
}));
vi.mock('../lib/native', () => ({ isNative: () => true }));
vi.mock('../lib/permissionDevice', () => ({
  primerItems: async () => h.items,
  requestPermission: (...a) => h.request(...a),
  openAppSettings: () => h.settings(),
}));

import { usePermissionPrimer } from '../hooks/usePermissionPrimer';
import { readAnsweredAt } from '../lib/permissionPrimer';

function Host({ onDone }) {
  const { ensure, primer } = usePermissionPrimer();
  return (
    <div>
      <button type="button" onClick={async () => { await ensure(['location', 'activity']); onDone(); }}>iniciar</button>
      {primer}
    </div>
  );
}

beforeEach(() => { localStorage.clear(); h.request.mockReset().mockResolvedValue(); h.settings.mockReset().mockResolvedValue(); });
afterEach(cleanup);

describe('usePermissionPrimer', () => {
  it('sem nada a explicar segue direto', async () => {
    h.items = [];
    const done = vi.fn();
    render(<Host onDone={done} />);
    fireEvent.click(screen.getByText('iniciar'));
    await waitFor(() => expect(done).toHaveBeenCalled());
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('explica cada permissão e só pede ao sistema depois do botão; segue após a resposta', async () => {
    h.items = [{ kind: 'location', mode: 'ask' }, { kind: 'activity', mode: 'ask' }];
    const done = vi.fn();
    render(<Host onDone={done} />);
    fireEvent.click(screen.getByText('iniciar'));
    const dialog = await screen.findByRole('dialog');
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(screen.getByText('Localização (GPS)')).toBeTruthy();
    expect(screen.getByText('Atividade física')).toBeTruthy();
    expect(screen.getAllByText('Se negar:')).toHaveLength(2);
    expect(h.request).not.toHaveBeenCalled();
    expect(document.activeElement.textContent).toBe('Entendi, continuar');

    let release;
    h.request.mockImplementationOnce(() => new Promise(r => { release = r; }));
    fireEvent.click(screen.getByText('Entendi, continuar'));
    await waitFor(() => expect(h.request).toHaveBeenCalledWith('location'));
    expect(done).not.toHaveBeenCalled(); // espera a resposta do sistema
    release();
    await waitFor(() => expect(h.request).toHaveBeenCalledWith('activity'));
    await waitFor(() => expect(done).toHaveBeenCalled());
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(readAnsweredAt('location')).toBeTruthy();
    expect(readAnsweredAt('activity')).toBeTruthy();
  });

  it('"Agora não" não pede nada, lembra a escolha e deixa a atividade seguir', async () => {
    h.items = [{ kind: 'location', mode: 'ask' }];
    const done = vi.fn();
    render(<Host onDone={done} />);
    fireEvent.click(screen.getByText('iniciar'));
    await screen.findByRole('dialog');
    fireEvent.click(screen.getByText('Agora não'));
    await waitFor(() => expect(done).toHaveBeenCalled());
    expect(h.request).not.toHaveBeenCalled();
    expect(readAnsweredAt('location')).toBeTruthy();
    expect(readAnsweredAt('activity')).toBeNull();
  });

  it('permissão bloqueada: orienta e abre as configurações em vez de pedir', async () => {
    h.items = [{ kind: 'activity', mode: 'settings' }];
    const done = vi.fn();
    render(<Host onDone={done} />);
    fireEvent.click(screen.getByText('iniciar'));
    await screen.findByText('Permissão bloqueada');
    fireEvent.click(screen.getByText('Abrir configurações'));
    await waitFor(() => expect(done).toHaveBeenCalled());
    expect(h.settings).toHaveBeenCalled();
    expect(h.request).not.toHaveBeenCalled();
  });
});
