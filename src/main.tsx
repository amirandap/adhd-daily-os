import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { ErrorBoundary } from './components/ErrorBoundary'
import { Logger } from './utils/logger'
import './utils/strictMode' // Import para logging de StrictMode

// Global error handler for unhandled promise rejections
window.addEventListener('unhandledrejection', (event) => {
  Logger.error('Unhandled promise rejection', event.reason);
  // Prevent the default handler from firing to avoid console spam
  event.preventDefault();
});

// Solo usar StrictMode en desarrollo para detectar side effects
// En producción, deshabilitarlo para evitar el overhead
const AppWrapper = import.meta.env.DEV 
  ? ({ children }: { children: React.ReactNode }) => <StrictMode>{children}</StrictMode>
  : ({ children }: { children: React.ReactNode }) => <>{children}</>;

createRoot(document.getElementById('root')!).render(
  <AppWrapper>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </AppWrapper>,
)

// Register service worker for offline support
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').then(reg => {
      console.warn('✅ Service Worker registered:', reg.scope);
    }).catch(err => {
      console.warn('⚠️ Service Worker registration failed:', err);
    });
  });
}
