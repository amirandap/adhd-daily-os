import { createContext, useContext, type ReactNode } from 'react';

/**
 * Prefijo de las pantallas del niño. Vacío en las rutas de siempre (`/`, `/tienda/premios`, `/timeline`…);
 * `/:familia/:nino` (p. ej. `/miranda/chichi`) cuando la vista cuelga de la URL del perfil. Las vistas
 * compuestas con él navegan dentro de su prefijo en vez de caer en `/` (que, con sesión de padre, es /admin).
 */
const ChildBaseContext = createContext('');

export function ChildBaseProvider({ base, children }: { base: string; children: ReactNode }) {
  return <ChildBaseContext.Provider value={base}>{children}</ChildBaseContext.Provider>;
}

export const useChildBase = (): string => useContext(ChildBaseContext);
