import { BrowserRouter as Router } from 'react-router-dom';
import { Suspense, useEffect } from 'react';
import { AppProvider } from './context/AppContext';
import { AuthProvider } from './context/AuthContext';
import { FamilyProvider } from './context/FamilyContext';
import { AppRoutes } from './routes/AppRoutes';
import { useBrowserSession } from './hooks/useBrowserSession';
import { initHABrowserConfig } from './services/homeassistant.browser';
import { environment } from './core/config/environment';
import { LoadingState } from './components/ui';
import { PwaStatusBanner } from './components/PwaStatusBanner';
import { SensorySync } from './components/SensorySync';
import { isEmbedSession } from './services/embedSession';

// Loading component simple
const LoadingScreen = () => (
  <div className="h-dvh flex items-center justify-center bg-slate-50">
    <LoadingState message="Cargando..." />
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
          <AppRoutes />
        </Suspense>
        {!isEmbedSession() && <PwaStatusBanner />}
      </Router>
      </AppProvider>
      </FamilyProvider>
    </AuthProvider>
  );
}

export default App;
