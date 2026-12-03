import { useState } from 'react';

// Divide uma tela longa em partes. Todas continuam montadas (o que foi digitado
// numa não se perde ao olhar outra e nada é buscado de novo); só uma aparece.
export default function Panels({ label, panels }) {
  const [active, setActive] = useState(panels[0].key);
  return (
    <>
      <div className="seg seg--panels" role="group" aria-label={label}>
        {panels.map(p => (
          <button
            key={p.key} type="button" aria-pressed={active === p.key}
            className={`seg__btn${active === p.key ? ' seg__btn--active' : ''}`}
            onClick={() => setActive(p.key)}
          >
            {p.label}
          </button>
        ))}
      </div>
      {panels.map(p => (
        <div key={p.key} className="stack" hidden={active !== p.key}>{p.content}</div>
      ))}
    </>
  );
}
