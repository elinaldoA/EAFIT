import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../../context/useAuth';
import { fetchRides, RIDE_SAVED_EVENT } from './rides';

// Pedais da pessoa logada; recarrega sempre que um é salvo ou apagado.
// rides === null enquanto carrega; error quando o servidor não respondeu.
export function useRides() {
  const { user } = useAuth();
  const [rides, setRides] = useState(null);
  const [error, setError] = useState(false);

  const load = useCallback(async () => {
    if (!user) return;
    try {
      setRides(await fetchRides(user.id));
      setError(false);
    } catch (err) {
      console.error('fetchRides:', err);
      setError(true);
    }
  }, [user]);

  useEffect(() => {
    load();
    window.addEventListener(RIDE_SAVED_EVENT, load);
    return () => window.removeEventListener(RIDE_SAVED_EVENT, load);
  }, [load]);

  return { rides, error };
}
