// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import MicroCard from './MicroCard';

afterEach(cleanup);

const ENTRIES = [
  { id: '1', micros: { ca: 300, fe: 4.5, c: 40 } },
  { id: '2', micros: { ca: 200.5 } },
  { id: '3' },
];

describe('MicroCard', () => {
  it('não aparece sem nenhum registro com micronutrientes', () => {
    const { container } = render(<MicroCard entries={[{ id: '1' }]} sexo="F" idade="30" />);
    expect(container.firstChild).toBeNull();
  });
  it('mostra os totais, o % da referência e avisa dos registros sem dado', () => {
    render(<MicroCard entries={ENTRIES} sexo="F" idade="30" />);
    expect(screen.getByText('🧬 Minerais e vitaminas de hoje')).toBeTruthy();
    expect(screen.getByText(/500,5 mg/)).toBeTruthy();
    expect(screen.getByText(/· 50%/)).toBeTruthy(); // cálcio 500,5 de 1000
    expect(screen.getByText(/25%/)).toBeTruthy(); // ferro 4,5 de 18
    expect(screen.getAllByRole('progressbar').length).toBe(3);
    expect(screen.getByText(/2 de 3 registros/)).toBeTruthy();
  });
  it('sem sexo: mostra os totais sem porcentagem e pede o dado ao Perfil', () => {
    render(<MicroCard entries={ENTRIES} sexo="" idade="" />);
    expect(screen.queryAllByRole('progressbar').length).toBe(0);
    expect(screen.getByText(/Informe sexo e idade no Perfil/)).toBeTruthy();
  });
  it('tudo da TACO: sem aviso de cobertura parcial', () => {
    render(<MicroCard entries={[ENTRIES[0]]} sexo="M" idade="30" />);
    expect(screen.getByText(/Dados da tabela TACO/)).toBeTruthy();
  });
});
