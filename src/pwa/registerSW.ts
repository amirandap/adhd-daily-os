/**
 * Registro del service worker (solo producción) y estado del aviso de
 * "versión nueva". La actualización es SIEMPRE iniciada por el usuario: el SW
 * nuevo queda en `waiting` hasta que se toca "Actualizar" (mensaje SKIP_WAITING).
 */
type Listener = () => void;

let updateReady = false;
let waitingWorker: ServiceWorker | null = null;
let reloadRequested = false;
const listeners = new Set<Listener>();

function setUpdateReady(worker: ServiceWorker | null) {
  waitingWorker = worker;
  updateReady = worker !== null;
  listeners.forEach(l => l());
}

export function subscribeUpdate(listener: Listener): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function getUpdateReady(): boolean {
  return updateReady;
}

/** Activa el SW nuevo y recarga cuando toma el control. */
export function applyUpdate(): void {
  reloadRequested = true;
  if (waitingWorker) waitingWorker.postMessage({ type: 'SKIP_WAITING' });
  else window.location.reload();
}

function watchInstalling(reg: ServiceWorkerRegistration) {
  const worker = reg.installing;
  if (!worker) return;
  worker.addEventListener('statechange', () => {
    // `controller` presente = ya había una versión corriendo → es una actualización.
    if (worker.state === 'installed' && navigator.serviceWorker.controller) setUpdateReady(worker);
  });
}

export function registerServiceWorker(): void {
  if (!('serviceWorker' in navigator) || !import.meta.env.PROD) return;

  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').then(reg => {
      if (reg.waiting && navigator.serviceWorker.controller) setUpdateReady(reg.waiting);
      reg.addEventListener('updatefound', () => watchInstalling(reg));
      // Una tablet kiosco casi nunca recarga: se busca versión nueva al volver a la app.
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') void reg.update().catch(() => {});
      });
    }).catch(err => {
      console.warn('⚠️ Service Worker registration failed:', err);
    });
  });

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloadRequested) window.location.reload();
  });
}
