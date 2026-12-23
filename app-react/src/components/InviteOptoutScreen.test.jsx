// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';

const { mockSend } = vi.hoisted(() => ({ mockSend: vi.fn() }));
vi.mock('../lib/trainerImport', () => ({ sendInviteOptout: mockSend }));

import InviteOptoutScreen from './InviteOptoutScreen';

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

describe('InviteOptoutScreen', () => {
  it('não descadastra ao abrir: só depois da escolha', async () => {
    mockSend.mockResolvedValue(true);
    render(<InviteOptoutScreen token="t.k" onClose={() => {}} />);
    expect(mockSend).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Não quero receber' }));
    expect(await screen.findByText('Pronto, você não vai mais receber esses convites')).toBeTruthy();
    expect(mockSend).toHaveBeenCalledWith('t.k', 'optout');
  });

  it('"Não conheço este personal" manda o motivo unknown', async () => {
    mockSend.mockResolvedValue(true);
    render(<InviteOptoutScreen token="t.k" onClose={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Não conheço este personal' }));
    expect(await screen.findByText(/Obrigado por avisar/)).toBeTruthy();
    expect(mockSend).toHaveBeenCalledWith('t.k', 'unknown');
  });

  it('falha: avisa, permite tentar de novo e seguir pro app', async () => {
    mockSend.mockResolvedValue(false);
    const onClose = vi.fn();
    render(<InviteOptoutScreen token="x" onClose={onClose} />);
    fireEvent.click(screen.getByRole('button', { name: 'Não quero receber' }));
    expect(await screen.findByText('Não foi possível registrar agora')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(screen.getByRole('button', { name: 'Não quero receber' })).toBeTruthy();
  });

  it('offline: não tenta enviar e mostra o erro', async () => {
    const spy = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    render(<InviteOptoutScreen token="x" onClose={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Não quero receber' }));
    expect(await screen.findByText('Não foi possível registrar agora')).toBeTruthy();
    expect(mockSend).not.toHaveBeenCalled();
    spy.mockRestore();
  });
});
