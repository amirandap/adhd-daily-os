import { BrowserRouter as Router, Routes, Route } from 'react-router-dom';
import { lazy, Suspense, useEffect } from 'react';
import { AppProvider } from './context/AppContext';
import { useBrowserSession } from './hooks/useBrowserSession';
import { initHABrowserConfig } from './services/homeassistant.browser';
import { environment } from './core/config/environment';
import './App.css';

// Dynamic imports para code-splitting
const MVPView = lazy(() => import('./components/MVPView').then(m => ({ default: m.MVPView })));
const TimelineView = lazy(() => import('./components/TimelineView').then(m => ({ default: m.TimelineView })));
const CalendarTimelineView = lazy(() => import('./components/CalendarTimelineView').then(m => ({ default: m.CalendarTimelineView })));
const PapaView = lazy(() => import('./components/PapaView'));
const AdminView = lazy(() => import('./components/AdminView').then(m => ({ default: m.AdminView })));
const SupermercadoView = lazy(() => import('./components/SupermercadoView').then(m => ({ default: m.SupermercadoView })));
const SupermercadoAdminView = lazy(() => import('./components/SupermercadoAdminView').then(m => ({ default: m.SupermercadoAdminView })));
const SupermercadoProductsView = lazy(() => import('./components/SupermercadoProductsView').then(m => ({ default: m.SupermercadoProductsView })));
const SupermercadoScanView = lazy(() => import('./components/SupermercadoScanView').then(m => ({ default: m.SupermercadoScanView })));
const SupermercadoAnalyticsView = lazy(() => import('./components/SupermercadoAnalyticsView').then(m => ({ default: m.SupermercadoAnalyticsView })));
const SupermercadoInvoicesView = lazy(() => import('./components/SupermercadoInvoicesView').then(m => ({ default: m.SupermercadoInvoicesView })));

// Loading component simple
const LoadingScreen = () => (
  <div style={{ 
    display: 'flex', 
    justifyContent: 'center', 
    alignItems: 'center', 
    height: '100vh',
    fontSize: '2rem',
    fontFamily: 'Comic Sans MS, cursive'
  }}>
    ⏳ Cargando...
  </div>
);

/**
 * Componente principal de la aplicación
 * Arquitectura basada en contextos y servicios
 */
function App() {
  useBrowserSession();

  // Auto-initialize browser HA config from server env at startup
  useEffect(() => {
    const apiKey = localStorage.getItem('adminToken') || import.meta.env.VITE_API_KEY || '';
    initHABrowserConfig(environment.apiUrl, apiKey);
  }, []);

  return (
    <AppProvider>
      <Router>
        <Suspense fallback={<LoadingScreen />}>
          <Routes>
            {/* Ruta principal para el niño (cards) */}
            <Route path="/" element={<MVPView />} />
            
            {/* Rutas de modales via URL — abren MVPView con modal activo */}
            <Route path="/tienda" element={<MVPView />} />
            <Route path="/tienda/premios" element={<MVPView />} />
            
            {/* Timeline con tareas estáticas */}
            <Route path="/timeline" element={<TimelineView />} />
            
            {/* Nuevo timeline con calendario ICS */}
            <Route path="/calendario" element={<CalendarTimelineView />} />
            
            {/* Ruta para papá/mamá - timeline */}
            <Route path="/papa" element={<PapaView />} />

            {/* Admin CRUD — gestión de tareas, premios y extras */}
            <Route path="/admin" element={<AdminView />} />
            <Route path="/admin/:tab" element={<AdminView />} />
            
            {/* Módulo Supermercado - Vista Nana */}
            <Route path="/supermercado" element={<SupermercadoView />} />

            {/* Módulo Supermercado - Vista Asistente (copia y hace el pedido) */}
            <Route path="/asistente" element={<SupermercadoView mode="asistente" />} />

            {/* Módulo Supermercado - Admin: gestión de pedidos y snooze */}
            <Route path="/supermercado/admin" element={<SupermercadoAdminView />} />

            {/* Módulo Supermercado - CRUD de productos */}
            <Route path="/supermercado/products" element={<SupermercadoProductsView />} />

            {/* Módulo Supermercado - Escáner de códigos de barra */}
            <Route path="/supermercado/scan" element={<SupermercadoScanView />} />

            {/* Módulo Supermercado - Análisis predictivo */}
            <Route path="/supermercado/analytics" element={<SupermercadoAnalyticsView />} />

            {/* Módulo Supermercado - Importar facturas PDF */}
            <Route path="/supermercado/invoices" element={<SupermercadoInvoicesView />} />
            
            {/* Fallback a la ruta principal */}
            <Route path="*" element={<MVPView />} />
          </Routes>
        </Suspense>
      </Router>
    </AppProvider>
  );
}

export default App;
