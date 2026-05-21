import { useState, useEffect } from 'react';

/**
 * Devuelve la hora actual y la actualiza cada minuto.
 * Cualquier componente o useMemo que dependa de este valor
 * se re-evalúa automáticamente a medida que avanza el día.
 */
export function useNow(intervalMs = 60_000): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}
