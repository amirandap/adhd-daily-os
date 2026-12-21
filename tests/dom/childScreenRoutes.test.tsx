// @vitest-environment jsdom
/**
 * Pantalla del niño por URL (`/:familia/:nino`): siempre la vista del niño (nunca /admin), con sesión de
 * padre o de niño; sin sesión va a login y conserva la URL; slug inexistente o ajeno → "no encontrado";
 * las rutas de siempre no cambian.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Suspense } from 'react';

const mocks = vi.hoisted(() => ({
  apiFetch: vi.fn(),
  auth: {} as Record<string, unknown>,
}));

vi.mock('../../src/context/AuthContext', () => ({ useAuth: () => mocks.auth }));
vi.mock('../../src/services/apiFetch', async orig => ({
  ...(await orig<typeof import('../../src/services/apiFetch')>()),
  apiFetch: mocks.apiFetch,
}));

vi.mock('../../src/components/MVPView', async () => {
  const { useChildBase } = await import('../../src/context/ChildBaseContext');
  return {
    MVPView: ({ routineMode }: { routineMode?: boolean }) => (
      <div data-testid="mvp">MVP base=[{useChildBase()}]{routineMode ? ' routine' : ''}</div>
    ),
  };
});
vi.mock('../../src/components/TimelineView', () => ({ TimelineView: () => <div>TIMELINE</div> }));
vi.mock('../../src/components/TimelineCatalogView', () => ({
  TimelineShopView: () => <div>TIMELINE-SHOP</div>,
  TimelineIncentivesView: () => <div>TIMELINE-INCENTIVES</div>,
}));
vi.mock('../../src/components/AdminView', () => ({ AdminView: () => <div>ADMIN-PANEL</div> }));
vi.mock('../../src/components/LandingView', () => ({ LandingView: () => <div>LANDING</div> }));
vi.mock('../../src/components/LoginView', () => ({
  LoginView: () => <div data-testid="login">LOGIN {useLocation().search}</div>,
}));

import { AppRoutes } from '../../src/routes/AppRoutes';
import { ApiError } from '../../src/services/apiFetch';

const PARENT = { user: null, betterAuthSession: { user: { id: 'p1' } }, isAuthenticated: true, isLoading: false, isSessionLoading: false };
const CHILD = { user: { role: 'child' }, betterAuthSession: null, isAuthenticated: true, isLoading: false, isSessionLoading: false };
const ANON = { user: null, betterAuthSession: null, isAuthenticated: false, isLoading: false, isSessionLoading: false };

const renderAt = (url: string) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[url]}>
        <Suspense fallback={<div>cargando</div>}>
          <AppRoutes />
        </Suspense>
      </MemoryRouter>
    </QueryClientProvider>,
  );
};

beforeEach(() => {
  mocks.apiFetch.mockReset().mockResolvedValue({ childId: 2, name: 'Chichi' });
  mocks.auth = PARENT;
});

describe('/:familia/:nino', () => {
  it('sesión de padre: abre la vista del niño y NO redirige a /admin', async () => {
    renderAt('/miranda/chichi');
    expect(await screen.findByTestId('mvp')).toHaveTextContent('MVP base=[/miranda/chichi]');
    expect(screen.queryByText('ADMIN-PANEL')).not.toBeInTheDocument();
    expect(mocks.apiFetch).toHaveBeenCalledWith('/api/child-screen/miranda/chichi', expect.anything());
  });

  it('sesión de niño (PIN): también abre la vista del niño', async () => {
    mocks.auth = CHILD;
    renderAt('/miranda/chichi');
    expect(await screen.findByTestId('mvp')).toBeInTheDocument();
  });

  it('sub-rutas bajo el prefijo: tienda, horario, timeline e incentivos', async () => {
    const { unmount } = renderAt('/miranda/chichi/tienda/premios');
    expect(await screen.findByTestId('mvp')).toHaveTextContent('base=[/miranda/chichi]');
    unmount();

    const horario = renderAt('/miranda/chichi/horario');
    expect(await screen.findByTestId('mvp')).toHaveTextContent('routine');
    horario.unmount();

    const timeline = renderAt('/miranda/chichi/timeline');
    expect(await screen.findByText('TIMELINE')).toBeInTheDocument();
    timeline.unmount();

    const incentivos = renderAt('/miranda/chichi/incentivos');
    expect(await screen.findByText('TIMELINE-INCENTIVES')).toBeInTheDocument();
    incentivos.unmount();

    renderAt('/miranda/chichi/timeline/tienda');
    expect(await screen.findByText('TIMELINE-SHOP')).toBeInTheDocument();
  });

  it('sin sesión: va a login conservando la URL y la familia; no consulta al servidor', async () => {
    mocks.auth = ANON;
    renderAt('/miranda/chichi/tienda/premios?cat=a');
    const login = await screen.findByTestId('login');
    const params = new URLSearchParams(login.textContent!.replace('LOGIN ', ''));
    expect(params.get('returnTo')).toBe('/miranda/chichi/tienda/premios?cat=a');
    expect(params.get('familySlug')).toBe('miranda');
    expect(mocks.apiFetch).not.toHaveBeenCalled();
  });

  it('slug inexistente o ajeno (404 del servidor) → "no encontrado", sin pistas', async () => {
    mocks.apiFetch.mockRejectedValue(new ApiError('nope', { status: 404 }));
    renderAt('/otra-familia/chichi');
    expect(await screen.findByText('Esta página no existe')).toBeInTheDocument();
    expect(screen.queryByTestId('mvp')).not.toBeInTheDocument();
  });

  it('primer segmento reservado o mal formado → no encontrado sin llamar al servidor', async () => {
    renderAt('/embed/algo/mas');
    expect(await screen.findByText('Esta página no existe')).toBeInTheDocument();
    expect(mocks.apiFetch).not.toHaveBeenCalled();
  });

  it('sub-ruta desconocida bajo el prefijo → no encontrado', async () => {
    renderAt('/miranda/chichi/algo-raro');
    expect(await screen.findByText('Esta página no existe')).toBeInTheDocument();
  });
});

describe('rutas de siempre (sin cambios)', () => {
  it('/ con sesión de padre sigue yendo a /admin', async () => {
    renderAt('/');
    expect(await screen.findByText('ADMIN-PANEL')).toBeInTheDocument();
  });

  it('/ con sesión de niño muestra MVPView sin prefijo', async () => {
    mocks.auth = CHILD;
    renderAt('/');
    expect(await screen.findByTestId('mvp')).toHaveTextContent('MVP base=[]');
  });

  it('/ sin sesión muestra la landing', async () => {
    mocks.auth = ANON;
    renderAt('/');
    expect(await screen.findByText('LANDING')).toBeInTheDocument();
  });

  it('/tienda/premios y /timeline siguen siendo sus rutas (no caen en /:familia/:nino)', async () => {
    const { unmount } = renderAt('/tienda/premios');
    expect(await screen.findByTestId('mvp')).toHaveTextContent('base=[]');
    unmount();
    renderAt('/timeline');
    expect(await screen.findByText('TIMELINE')).toBeInTheDocument();
    expect(mocks.apiFetch).not.toHaveBeenCalled();
  });

  it('/admin/:tab sigue siendo admin', async () => {
    renderAt('/admin/tareas');
    expect(await screen.findByText('ADMIN-PANEL')).toBeInTheDocument();
  });

  it('ruta protegida sin sesión: login con returnTo a esa ruta', async () => {
    mocks.auth = ANON;
    renderAt('/admin');
    const login = await screen.findByTestId('login');
    expect(new URLSearchParams(login.textContent!.replace('LOGIN ', '')).get('returnTo')).toBe('/admin');
  });
});
