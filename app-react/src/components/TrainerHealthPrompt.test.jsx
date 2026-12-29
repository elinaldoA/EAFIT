// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';

const h = vi.hoisted(() => ({
  fetchMyTrainer: vi.fn(), fetchShareHealth: vi.fn(), setShareHealth: vi.fn(),
  auth: { user: { id: 'u1' } },
}));
vi.mock('../context/useAuth', () => ({ useAuth: () => h.auth }));
vi.mock('../lib/trainer', () => ({ fetchMyTrainer: h.fetchMyTrainer }));
vi.mock('../lib/trainerHealth', () => ({ fetchShareHealth: h.fetchShareHealth, setShareHealth: h.setShareHealth }));

import TrainerHealthPrompt from './TrainerHealthPrompt';

beforeEach(() => {
  vi.clearAllMocks();
  h.fetchMyTrainer.mockResolvedValue({ name: 'Ana' });
  h.fetchShareHealth.mockResolvedValue(null);
  h.setShareHealth.mockResolvedValue();
});
afterEach(cleanup);

describe('TrainerHealthPrompt', () => {
  it.each([['Compartilhar', true], ['Não compartilhar', false]])('"%s" grava a escolha e fecha', async (label, share) => {
    render(<TrainerHealthPrompt />);
    fireEvent.click(await screen.findByText(label));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(h.setShareHealth).toHaveBeenCalledWith(share);
  });

  it.each([true, false])('quem já respondeu (%s) não vê o aviso', async choice => {
    h.fetchShareHealth.mockResolvedValue(choice);
    render(<TrainerHealthPrompt />);
    await waitFor(() => expect(h.fetchShareHealth).toHaveBeenCalled());
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('sem personal não pergunta nada', async () => {
    h.fetchMyTrainer.mockResolvedValue(null);
    render(<TrainerHealthPrompt />);
    await waitFor(() => expect(h.fetchMyTrainer).toHaveBeenCalled());
    expect(h.fetchShareHealth).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('fechar não grava escolha nenhuma', async () => {
    render(<TrainerHealthPrompt />);
    fireEvent.click(await screen.findByLabelText('Fechar'));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(h.setShareHealth).not.toHaveBeenCalled();
  });
});
