// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import IconText from './IconText';

const draw = (text, tone) => render(<p><IconText tone={tone}>{text}</IconText></p>).container.querySelector('p');

describe('IconText', () => {
  afterEach(cleanup);

  it('emoji que abre o texto vira ícone, na cor pedida', () => {
    const p = draw('🩹 Dor relatada', 'danger');
    expect(p.textContent.trim()).toBe('Dor relatada');
    expect(p.querySelector('svg').getAttribute('class')).toBe('ui-icon ui-icon--inline ui-icon--danger');
  });

  it('vale também depois de " · " e com emoji composto', () => {
    const p = draw('🧑‍🏫 EAFIT · 📝 com observação');
    expect(p.querySelectorAll('svg')).toHaveLength(2);
    expect(p.textContent.replace(/\s+/g, ' ').trim()).toBe('EAFIT · com observação');
  });

  it('emoji no meio (nome de aluno) e emoji sem ícone ficam como estão', () => {
    expect(draw('📅 Aulas com 🔥 Bia').textContent.trim()).toBe('Aulas com 🔥 Bia');
    const semIcone = draw('🎃 Abóbora');
    expect(semIcone.textContent).toBe('🎃 Abóbora');
    expect(semIcone.querySelector('svg')).toBeNull();
  });
});
