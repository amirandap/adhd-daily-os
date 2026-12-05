import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { MotionConfig } from 'framer-motion'
import './index.css'
import App from './App.tsx'
import { ErrorBoundary } from './components/ErrorBoundary'
import { Logger } from './utils/logger'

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
      <MotionConfig reducedMotion="user">
        <App />
      </MotionConfig>
    </ErrorBoundary>
  </AppWrapper>,
)

// Remove the inline app-shell loader once React has mounted. Defer to the
// next animation frame so we don't fight the CSS `#root:not(:empty)` rule
// on fast networks (avoids any flicker between shell and first React paint).
requestAnimationFrame(() => {
  document.getElementById('app-shell-loader')?.remove();
});

// En dev el SW cachea el app shell (y la página "Sin conexión" si el servidor
// cae un momento), rompiendo localhost:4010 hasta limpiarlo a mano: solo se
// registra en producción y en dev se desregistra cualquier SW previo.
if ('serviceWorker' in navigator && !import.meta.env.PROD) {
  void navigator.serviceWorker.getRegistrations().then(regs => regs.forEach(reg => void reg.unregister()));
}

// Register service worker for offline support
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').then(reg => {
      console.warn('✅ Service Worker registered:', reg.scope);
    }).catch(err => {
      console.warn('⚠️ Service Worker registration failed:', err);
    });
  });
}
