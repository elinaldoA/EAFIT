import { useLayoutEffect, useRef } from 'react';

const EASE_OUT = 'cubic-bezier(0.23, 1, 0.32, 1)';

// Quando `index` muda, o conteúdo entra pelo lado para onde se andou (12px,
// 160ms). Anima o elemento que já existe, sem recriar nada dentro dele. Com
// "menos movimento" no sistema, só surge, sem deslocar.
export function useSlideOnChange(ref, index) {
  const previous = useRef(index);

  useLayoutEffect(() => {
    const from = previous.current;
    previous.current = index;
    const el = ref.current;
    if (from === index || !el?.animate) return undefined;
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const shift = reduced ? 'none' : `translateX(${index > from ? 12 : -12}px)`;
    const animation = el.animate(
      [{ opacity: 0, transform: shift }, { opacity: 1, transform: 'none' }],
      { duration: 160, easing: EASE_OUT },
    );
    return () => animation.cancel();
  }, [ref, index]);
}
