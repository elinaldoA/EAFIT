import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../../context/useAuth';
import { fetchWalks, WALK_SAVED_EVENT } from './walks';

// Caminhadas da pessoa logada; recarrega sempre que uma é salva ou apagada.
// walks === null enquanto carrega; error quando o servidor não respondeu.
export function useWalks() {
  const { user } = useAuth();
  const [walks, setWalks] = useState(null);
  const [error, setError] = useState(false);

  const load = useCallback(async () => {
    if (!user) return;
    try {
      setWalks(await fetchWalks(user.id));
      setError(false);
    } catch (err) {
      console.error('fetchWalks:', err);
      setError(true);
    }
  }, [user]);

  useEffect(() => {
    load();
    window.addEventListener(WALK_SAVED_EVENT, load);
    return () => window.removeEventListener(WALK_SAVED_EVENT, load);
  }, [load]);

  return { walks, error, reload: load };
}
