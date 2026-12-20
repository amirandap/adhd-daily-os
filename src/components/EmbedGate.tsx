import { useEffect } from 'react';
import type { FC, ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ApiError, apiFetch } from '../services/apiFetch';
import { getEmbedToken } from '../services/embedSession';
import { EmbedScopeContext, parseEmbedScope } from '../services/embedScope';

const STATUS_PATH = '/api/embed/status';
/** Re-verifica el token cada 5 min: si se revoca, la pantalla de pared lo muestra en vez de quedarse congelada. */
const STATUS_REFETCH_MS = 5 * 60 * 1000;

const Notice: FC<{ title: string; detail: string }> = ({ title, detail }) => (
  <div className="timeline-root timeline-embed flex h-dvh items-center justify-center p-6 text-center" role="alert">
    <div>
      <div className="mb-3 text-5xl" aria-hidden="true">🔒</div>
      <p className="text-lg font-bold text-gray-700">{title}</p>
      <p className="mt-1 text-sm text-gray-600">{detail}</p>
    </div>
  </div>
);

interface EmbedGateProps {
  children: ReactNode;
  /** Pantallas que escriben (tienda, incentivos): el alcance `read` no las abre. */
  requireInteractive?: boolean;
}

/**
 * Puerta de las pantallas `/embed/*` (iframe de Home Assistant, token en `#t=…`, sin PIN):
 * verifica el token con `/api/embed/status`, publica su alcance (`read` | `interactive`) y solo
 * entonces monta la vista. El alcance lo decide el SERVIDOR (el cliente nunca lo elige), y
 * aun si la UI se manipulara, la API rechaza con 403 toda escritura fuera de la lista blanca.
 */
export const EmbedGate: FC<EmbedGateProps> = ({ children, requireInteractive = false }) => {
  const hasToken = getEmbedToken() !== null;
  const { data, error, isPending } = useQuery({
    queryKey: ['embed-status'],
    queryFn: ({ signal }) => apiFetch<{ ok: boolean; scope?: unknown }>(STATUS_PATH, { signal }),
    enabled: hasToken,
    retry: false,
    refetchInterval: STATUS_REFETCH_MS,
  });

  // Fondo transparente también en las pantallas de aviso.
  useEffect(() => {
    document.documentElement.classList.add('tl-embed-page');
    return () => document.documentElement.classList.remove('tl-embed-page');
  }, []);

  if (!hasToken) {
    return <Notice title="Falta el enlace de acceso" detail="Abre la tarjeta con el enlace completo del camino diario." />;
  }
  if (error instanceof ApiError && error.status === 401) {
    return <Notice title="Enlace de acceso inválido o revocado" detail="Pide un enlace nuevo a papá o mamá." />;
  }
  if (isPending) return null;

  const scope = parseEmbedScope(data?.scope);
  if (requireInteractive && scope !== 'interactive') {
    return <Notice title="Esta pantalla es solo para ver" detail="Pide a papá o mamá un enlace interactivo para usar la tienda y los incentivos." />;
  }
  return <EmbedScopeContext.Provider value={scope}>{children}</EmbedScopeContext.Provider>;
};

export default EmbedGate;
