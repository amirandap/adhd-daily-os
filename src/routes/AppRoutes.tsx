import { Routes, Route, Navigate } from 'react-router-dom';
import { lazy } from 'react';
import { useAuth } from '../context/AuthContext';
import { ICSCalendarProvider } from '../context/ICSCalendarProvider';
import { ProtectedRoute } from '../components/ProtectedRoute';
import { ChildScreen } from './ChildScreen';
import { MVPView, NotFoundView, TimelineIncentivesView, TimelineShopView, TimelineView } from './lazyViews';

const EmbedGate = lazy(() => import('../components/EmbedGate').then(m => ({ default: m.EmbedGate })));
const CalendarTimelineView = lazy(() => import('../components/CalendarTimelineView').then(m => ({ default: m.CalendarTimelineView })));
const PapaView = lazy(() => import('../components/PapaView'));
const AdminView = lazy(() => import('../components/AdminView').then(m => ({ default: m.AdminView })));
const SupermercadoView = lazy(() => import('../components/SupermercadoView').then(m => ({ default: m.SupermercadoView })));
const SupermercadoAdminView = lazy(() => import('../components/SupermercadoAdminView').then(m => ({ default: m.SupermercadoAdminView })));
const SupermercadoProductsView = lazy(() => import('../components/SupermercadoProductsView').then(m => ({ default: m.SupermercadoProductsView })));
const SupermercadoScanView = lazy(() => import('../components/SupermercadoScanView').then(m => ({ default: m.SupermercadoScanView })));
const SupermercadoAnalyticsView = lazy(() => import('../components/SupermercadoAnalyticsView').then(m => ({ default: m.SupermercadoAnalyticsView })));
const SupermercadoInvoicesView = lazy(() => import('../components/SupermercadoInvoicesView').then(m => ({ default: m.SupermercadoInvoicesView })));
const LoginView = lazy(() => import('../components/LoginView').then(m => ({ default: m.LoginView })));
const SignupView = lazy(() => import('../components/SignupView').then(m => ({ default: m.SignupView })));
const OnboardingWizard = lazy(() => import('../components/onboarding/OnboardingWizard').then(m => ({ default: m.OnboardingWizard })));
const SlugView = lazy(() => import('../components/SlugView').then(m => ({ default: m.SlugView })));
const LandingView = lazy(() => import('../components/LandingView').then(m => ({ default: m.LandingView })));
const IncidentReportForm = lazy(() => import('../components/IncidentReportForm').then(m => ({ default: m.IncidentReportForm })));

// Root route: landing for unauthenticated, and profile-aware for authenticated —
// a child (PIN) lands on MVPView (kid view), while a parent (better-auth session,
// no active child token) is routed to /admin, the adult profile's default view.
// A parent "viewing as" a child has a child token, so that takes precedence and
// keeps them on MVPView until they switch back.
// Para abrir SIEMPRE la pantalla del niño (sin importar la sesión) se usa `/:familia/:nino`, ver ChildScreen.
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

/** Mapa de rutas de la app. Las pantallas del niño por URL (`/:familia/:nino`) viven en `ChildScreen`. */
export function AppRoutes() {
  return (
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

      {/* Pantalla del niño por URL: /:familia/:nino y sub-rutas (tienda/premios, timeline, horario…).
          Dos segmentos dinámicos: pierde frente a TODA ruta estática de dos segmentos (/tienda/premios,
          /admin/:tab, /embed/…), así que no las pisa. */}
      <Route path="/:familia/:nino/*" element={<ChildScreen />} />

      {/* Rutas desconocidas (varios segmentos): 404 con botón para volver al inicio */}
      <Route path="*" element={<NotFoundView />} />
    </Routes>
  );
}
