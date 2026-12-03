import { useCallback, useRef } from 'react';

// Quando uma consulta é refeita (outro filtro, outro mês) a resposta antiga pode
// chegar depois da nova. `const isLatest = begin()` antes de buscar e
// `if (isLatest())` antes de gravar o resultado descarta a atrasada.
export function useLatest() {
  const seq = useRef(0);
  return useCallback(() => {
    const mine = ++seq.current;
    return () => mine === seq.current;
  }, []);
}
