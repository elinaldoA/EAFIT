// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import { Paged } from './ShowMore';

afterEach(cleanup);

const items = Array.from({ length: 7 }, (_, i) => `item ${i}`);
const list = resetKey => (
  <Paged items={items} size={3} resetKey={resetKey}>
    {visible => <ul>{visible.map(i => <li key={i}>{i}</li>)}</ul>}
  </Paged>
);

describe('Paged', () => {
  it('mostra mais a cada toque e volta à primeira página quando o filtro muda, mesmo voltando ao anterior', () => {
    const view = render(list('a'));
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
    fireEvent.click(screen.getByRole('button'));
    expect(screen.getAllByRole('listitem')).toHaveLength(6);

    view.rerender(list('b'));
    expect(screen.getAllByRole('listitem')).toHaveLength(3);

    view.rerender(list('a'));
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
  });
});
