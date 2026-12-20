import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { lazy, Suspense, useEffect } from 'react';
import { AppProvider } from './context/AppContext';
import { AuthProvider, useAuth } from './context/AuthContext';
import { FamilyProvider } from './context/FamilyContext';
import { ICSCalendarProvider } from './context/ICSCalendarProvider';
import { ProtectedRoute } from './components/ProtectedRoute';
import { useBrowserSession } from './hooks/useBrowserSession';
import { initHABrowserConfig } from './services/homeassistant.browser';
import { environment } from './core/config/environment';
import { LoadingState } from './components/ui';
import { PwaStatusBanner } from './components/PwaStatusBanner';
import { SensorySync } from './components/SensorySync';
import { isEmbedSession } from './services/embedSession';

// Dynamic imports para code-splitting.
// MVPView es la vista de Chichi (el caso de uso dominante): se arranca su
// descarga al evaluar este módulo, no cuando el auth resuelve, para que el
// chunk baje en paralelo con la request de sesión y no en una segunda ola.
const mvpViewChunk = import('./components/MVPView').then(m => ({ default: m.MVPView }));
const MVPView = lazy(() => mvpViewChunk);
const TimelineView = lazy(() => import('./components/TimelineView').then(m => ({ default: m.TimelineView })));
const TimelineShopView = lazy(() => import('./components/TimelineCatalogView').then(m => ({ default: m.TimelineShopView })));
const TimelineIncentivesView = lazy(() => import('./components/TimelineCatalogView').then(m => ({ default: m.TimelineIncentivesView })));
const EmbedGate = lazy(() => import('./components/EmbedGate').then(m => ({ default: m.EmbedGate })));
const CalendarTimelineView = lazy(() => import('./components/CalendarTimelineView').then(m => ({ default: m.CalendarTimelineView })));
const PapaView = lazy(() => import('./components/PapaView'));
const AdminView = lazy(() => import('./components/AdminView').then(m => ({ default: m.AdminView })));
const SupermercadoView = lazy(() => import('./components/SupermercadoView').then(m => ({ default: m.SupermercadoView })));
const SupermercadoAdminView = lazy(() => import('./components/SupermercadoAdminView').then(m => ({ default: m.SupermercadoAdminView })));
const SupermercadoProductsView = lazy(() => import('./components/SupermercadoProductsView').then(m => ({ default: m.SupermercadoProductsView })));
const SupermercadoScanView = lazy(() => import('./components/SupermercadoScanView').then(m => ({ default: m.SupermercadoScanView })));
const SupermercadoAnalyticsView = lazy(() => import('./components/SupermercadoAnalyticsView').then(m => ({ default: m.SupermercadoAnalyticsView })));
const SupermercadoInvoicesView = lazy(() => import('./components/SupermercadoInvoicesView').then(m => ({ default: m.SupermercadoInvoicesView })));
const LoginView = lazy(() => import('./components/LoginView').then(m => ({ default: m.LoginView })));
const SignupView = lazy(() => import('./components/SignupView').then(m => ({ default: m.SignupView })));
const OnboardingWizard = lazy(() => import('./components/onboarding/OnboardingWizard').then(m => ({ default: m.OnboardingWizard })));
const SlugView = lazy(() => import('./components/SlugView').then(m => ({ default: m.SlugView })));
const LandingView = lazy(() => import('./components/LandingView').then(m => ({ default: m.LandingView })));
const NotFoundView = lazy(() => import('./components/NotFoundView').then(m => ({ default: m.NotFoundView })));
const IncidentReportForm = lazy(() => import('./components/IncidentReportForm').then(m => ({ default: m.IncidentReportForm })));

// Root route: landing for unauthenticated, and profile-aware for authenticated —
// a child (PIN) lands on MVPView (kid view), while a parent (better-auth session,
// no active child token) is routed to /admin, the adult profile's default view.
// A parent "viewing as" a child has a child token, so that takes precedence and
// keeps them on MVPView until they switch back.
function RootRoute() {
  const { user, betterAuthSession, isAuthenticated, isLoading } = useAuth();
  if (isLoading) return null;
  if (!isAuthenticated) return <LandingView />;
  const isViewingAsChild = user?.role === 'child';
  if (!isViewingAsChild && betterAuthSession?.user) {
    return <Navigate to="/admin" replace />;
  }
  return <MVPView />;
}

// Loading component simple
const LoadingScreen = () => (
  <div className="h-dvh flex items-center justify-center bg-slate-50">
    <LoadingState message="Cargando..." />
  </div>
);

// Root route: landing for unauthenticated, MVPView for authenticated
/**
 * Componente principal de la aplicación
 * Arquitectura basada en contextos y servicios
 */
function App() {
  useBrowserSession();

  // Auto-initialize browser HA config from server env at startup
  useEffect(() => {
    if (isEmbedSession()) return; // iframe de solo lectura: sin configuración de HA/admin
    const apiKey = localStorage.getItem('adminToken') || import.meta.env.VITE_API_KEY || '';
    initHABrowserConfig(environment.apiUrl, apiKey);
  }, []);

  return (
    <AuthProvider>
      <FamilyProvider>
      <AppProvider>
      <SensorySync />
      <Router>
        <Suspense fallback={<LoadingScreen />}>
          <Routes>
            {/* Login */}
            <Route path="/login" element={<LoginView />} />

            {/* Public signup */}
            <Route path="/signup" element={<SignupView />} />
            <Route path="/bienvenida" element={<ProtectedRoute requiredRole="parent"><OnboardingWizard /></ProtectedRoute>} />

            {/* Ruta principal: landing si no autenticado, app si autenticado */}
            <Route path="/" element={<RootRoute />} />
            
            {/* Rutina lineal por horario (alternativa a la vista clásica de "/") */}
            <Route path="/horario" element={<ProtectedRoute><MVPView routineMode /></ProtectedRoute>} />

            {/* Rutas de modales via URL — abren MVPView con modal activo */}
            <Route path="/tienda" element={<ProtectedRoute><MVPView /></ProtectedRoute>} />
            <Route path="/tienda/premios" element={<ProtectedRoute><MVPView /></ProtectedRoute>} />

            {/* Camino diario para el iframe de Home Assistant (token en #t=…, sin PIN). El alcance (read | interactive)
                lo decide el servidor; tienda e incentivos viven también bajo /embed/ (único prefijo enmarcable) y exigen `interactive`. */}
            <Route path="/embed/timeline" element={<EmbedGate><TimelineView /></EmbedGate>} />
            <Route path="/embed/tienda" element={<EmbedGate requireInteractive><TimelineShopView /></EmbedGate>} />
            <Route path="/embed/incentivos" element={<EmbedGate requireInteractive><TimelineIncentivesView /></EmbedGate>} />

            {/* Timeline con tareas estáticas */}
            <Route path="/timeline" element={<ProtectedRoute><TimelineView /></ProtectedRoute>} />
            {/* Tienda con el formato del timeline (misma altura, tema y ?embed=1) */}
            <Route path="/timeline/tienda" element={<ProtectedRoute><TimelineShopView /></ProtectedRoute>} />
            {/* Visor de incentivos: la misma vista y la misma ficha, con otros colores y valores */}
            <Route path="/timeline/incentivos" element={<ProtectedRoute><TimelineIncentivesView /></ProtectedRoute>} />

            {/* Nuevo timeline con calendario ICS */}
            <Route path="/calendario" element={<ProtectedRoute><ICSCalendarProvider><CalendarTimelineView /></ICSCalendarProvider></ProtectedRoute>} />

            {/* Registro de incidentes — log de comportamiento de Chichi */}
            <Route path="/incidentes" element={<ProtectedRoute><IncidentReportForm /></ProtectedRoute>} />
            
            {/* Ruta para papá/mamá - timeline */}
            <Route path="/papa" element={<ProtectedRoute requiredRole="parent"><PapaView /></ProtectedRoute>} />

            {/* Admin CRUD — gestión de tareas, premios y extras */}
            <Route path="/admin" element={<ProtectedRoute requiredRole="parent"><AdminView /></ProtectedRoute>} />
            <Route path="/admin/:tab" element={<ProtectedRoute requiredRole="parent"><AdminView /></ProtectedRoute>} />
            <Route path="/admin/:tab/:view" element={<ProtectedRoute requiredRole="parent"><AdminView /></ProtectedRoute>} />
            <Route path="/admin/:tab/:view/:sub" element={<ProtectedRoute requiredRole="parent"><AdminView /></ProtectedRoute>} />
            
            {/* Módulo Supermercado — requiere sesión (organizationId se resuelve desde
                el session cookie de better-auth; sin login no hay forma de scopear
                estos datos a la familia correcta). */}
            {/* Módulo Supermercado - Vista Nana */}
            <Route path="/supermercado" element={<ProtectedRoute><SupermercadoView /></ProtectedRoute>} />

            {/* Módulo Supermercado - Vista Asistente (copia y hace el pedido) */}
            <Route path="/asistente" element={<ProtectedRoute><SupermercadoView mode="asistente" /></ProtectedRoute>} />

            {/* Módulo Supermercado - Admin: gestión de pedidos y snooze */}
            <Route path="/supermercado/admin" element={<ProtectedRoute><SupermercadoAdminView /></ProtectedRoute>} />

            {/* Módulo Supermercado - CRUD de productos */}
            <Route path="/supermercado/products" element={<ProtectedRoute><SupermercadoProductsView /></ProtectedRoute>} />

            {/* Módulo Supermercado - Escáner de códigos de barra */}
            <Route path="/supermercado/scan" element={<ProtectedRoute><SupermercadoScanView /></ProtectedRoute>} />

            {/* Módulo Supermercado - Análisis predictivo */}
            <Route path="/supermercado/analytics" element={<ProtectedRoute><SupermercadoAnalyticsView /></ProtectedRoute>} />

            {/* Módulo Supermercado - Importar facturas PDF */}
            <Route path="/supermercado/invoices" element={<ProtectedRoute><SupermercadoInvoicesView /></ProtectedRoute>} />
            
            {/* Slug-based family routes — must be AFTER all specific routes */}
            <Route path="/:slug" element={<SlugView />} />

            {/* Rutas desconocidas (varios segmentos): 404 con botón para volver al inicio */}
            <Route path="*" element={<NotFoundView />} />
          </Routes>
        </Suspense>
        {!isEmbedSession() && <PwaStatusBanner />}
      </Router>
      </AppProvider>
      </FamilyProvider>
    </AuthProvider>
  );
}

export default App;
