// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useSlideOnChange } from './useSlideOnChange';

const setup = () => {
  const el = { animate: vi.fn(() => ({ cancel: vi.fn() })) };
  const ref = { current: el };
  const hook = renderHook(({ index }) => useSlideOnChange(ref, index), { initialProps: { index: 1 } });
  return { el, hook };
};
const firstFrame = el => el.animate.mock.calls.at(-1)[0][0];

describe('useSlideOnChange', () => {
  afterEach(() => { delete window.matchMedia; });

  it('não anima na primeira vez nem sem mudança', () => {
    const { el, hook } = setup();
    hook.rerender({ index: 1 });
    expect(el.animate).not.toHaveBeenCalled();
  });

  it('avançar entra pela direita; voltar, pela esquerda', () => {
    const { el, hook } = setup();
    hook.rerender({ index: 2 });
    expect(firstFrame(el).transform).toBe('translateX(12px)');
    hook.rerender({ index: 0 });
    expect(firstFrame(el).transform).toBe('translateX(-12px)');
  });

  it('com "menos movimento" só surge, sem deslocar', () => {
    window.matchMedia = () => ({ matches: true });
    const { el, hook } = setup();
    hook.rerender({ index: 2 });
    expect(firstFrame(el)).toEqual({ opacity: 0, transform: 'none' });
  });
});
