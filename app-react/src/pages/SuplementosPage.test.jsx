// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';

const h = vi.hoisted(() => ({ flags: {} }));
vi.mock('../context/useAuth', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));
vi.mock('../context/useAppConfig', () => ({ useAppConfig: () => ({ config: { flags: h.flags } }) }));
vi.mock('../components/Supplements', () => ({ default: ({ userId }) => <div>supp:{userId}</div> }));

import SuplementosPage from './SuplementosPage';

afterEach(() => { cleanup(); h.flags = {}; });

describe('SuplementosPage', () => {
  it('mostra a lista de suplementos da pessoa', () => {
    render(<SuplementosPage />);
    expect(screen.getByText('supp:u1')).toBeTruthy();
  });

  it('com o recurso desligado no painel, mostra o estado indisponível', () => {
    h.flags = { suplementos: false };
    render(<SuplementosPage />);
    expect(screen.queryByText('supp:u1')).toBeNull();
    expect(screen.getByText('Suplementos e medicamentos indisponíveis')).toBeTruthy();
  });
});
