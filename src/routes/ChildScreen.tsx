import { Navigate, Route, Routes, useLocation, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../context/AuthContext';
import { ChildBaseProvider } from '../context/ChildBaseContext';
import { apiFetch } from '../services/apiFetch';
import { ApiError } from '../core/services/api.service';
import { ErrorState, LoadingState } from '../components/ui';
import { RESERVED_SLUGS } from '../utils/reservedSlugs';
import { loginPathWithReturn } from '../utils/returnTo';
import { MVPView, NotFoundView, TimelineIncentivesView, TimelineShopView, TimelineView } from './lazyViews';

const SLUG_FORMAT = /^[a-z0-9][a-z0-9-]{0,99}$/i;

const Spinner = () => (
  <div className="h-dvh flex items-center justify-center bg-slate-50">
    <LoadingState message="Cargando..." />
  </div>
);

/**
 * Pantalla del niño por URL: `/:familia/:nino` y sus sub-rutas (`/miranda/chichi/tienda/premios`…).
 *
 *  · Siempre es la vista del niño: aunque el navegador tenga una sesión de padre NUNCA redirige a /admin
 *    (eso solo lo hace `/`, ver `RootRoute`). Sirve igual con sesión de niño (PIN).
 *  · Sin sesión → /login conservando la URL (`returnTo`); tras entrar vuelve aquí.
 *  · Que el slug exista y sea de la familia de la sesión lo decide el servidor (`/api/child-screen`); cualquier
 *    miss (inexistente, ajeno, inactivo, de otro niño) es el mismo "no encontrado". No concede permisos: los
 *    datos siguen saliendo de las rutas del niño con su propia autorización.
 */
export function ChildScreen() {
  const { familia = '', nino = '' } = useParams<{ familia: string; nino: string }>();
  const location = useLocation();
  const { isAuthenticated, isLoading } = useAuth();

  const validShape = SLUG_FORMAT.test(familia) && SLUG_FORMAT.test(nino) && !RESERVED_SLUGS.has(familia.toLowerCase());
  const enabled = validShape && isAuthenticated;

  const screen = useQuery({
    queryKey: ['child-screen', familia.toLowerCase(), nino.toLowerCase()],
    queryFn: ({ signal }) =>
      apiFetch<{ childId: number }>(`/api/child-screen/${encodeURIComponent(familia)}/${encodeURIComponent(nino)}`, { signal }),
    enabled,
    retry: false,
    staleTime: 60_000,
  });

  if (!validShape) return <NotFoundView />;
  if (isLoading) return <Spinner />;
  if (!isAuthenticated) {
    return <Navigate to={loginPathWithReturn(`${location.pathname}${location.search}${location.hash}`, familia)} replace />;
  }
  if (screen.isPending) return <Spinner />;
  if (screen.isError) {
    const status = screen.error instanceof ApiError ? screen.error.status : null;
    // 404 = no existe / no es de tu familia / no es tu perfil. 401 lo resuelve AuthContext (vuelve a login).
    if (status === 404) return <NotFoundView />;
    if (status === 401) return <Spinner />;
    return <ErrorState message="No pudimos abrir esta pantalla. Intenta de nuevo." onRetry={() => void screen.refetch()} />;
  }

  return (
    <ChildBaseProvider base={`/${familia}/${nino}`}>
      <Routes>
        <Route index element={<MVPView />} />
        <Route path="horario" element={<MVPView routineMode />} />
        <Route path="tienda" element={<MVPView />} />
        <Route path="tienda/premios" element={<MVPView />} />
        <Route path="timeline" element={<TimelineView />} />
        <Route path="timeline/tienda" element={<TimelineShopView />} />
        <Route path="timeline/incentivos" element={<TimelineIncentivesView />} />
        <Route path="incentivos" element={<TimelineIncentivesView />} />
        <Route path="*" element={<NotFoundView />} />
      </Routes>
    </ChildBaseProvider>
  );
}
