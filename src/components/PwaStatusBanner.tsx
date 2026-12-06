import { useEffect, useSyncExternalStore } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { applyUpdate, getUpdateReady, subscribeUpdate } from '../pwa/registerSW';
import { SAVED_OFFLINE_MESSAGE, offlineQueueStore, replayOfflineQueue } from '../services/offlineTasks';

/**
 * Avisos discretos al pie: acciones guardadas sin conexión y versión nueva.
 * También dispara el reenvío de la cola al reconectar y al volver a la app.
 */
export function PwaStatusBanner() {
  const queryClient = useQueryClient();
  const pending = useSyncExternalStore(offlineQueueStore.subscribe, () => offlineQueueStore.getSnapshot().length);
  const updateReady = useSyncExternalStore(subscribeUpdate, getUpdateReady);

  useEffect(() => {
    const replay = () => { void replayOfflineQueue(queryClient); };
    const onVisible = () => { if (document.visibilityState === 'visible') replay(); };
    replay();
    window.addEventListener('online', replay);
    window.addEventListener('focus', replay);
    document.addEventListener('visibilitychange', onVisible);
    // Respaldo: algunos WebView kiosco no emiten `online` de forma fiable.
    const interval = window.setInterval(replay, 60_000);
    return () => {
      window.removeEventListener('online', replay);
      window.removeEventListener('focus', replay);
      document.removeEventListener('visibilitychange', onVisible);
      window.clearInterval(interval);
    };
  }, [queryClient]);

  if (pending === 0 && !updateReady) return null;

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-3 z-50 flex flex-col items-center gap-2 px-3" role="status" aria-live="polite">
      {pending > 0 && (
        <div className="pointer-events-auto rounded-full bg-slate-700/90 px-4 py-2 text-sm font-semibold text-white shadow-md">
          {SAVED_OFFLINE_MESSAGE}
        </div>
      )}
      {updateReady && (
        <div className="pointer-events-auto flex items-center gap-3 rounded-full bg-violet-600 px-4 py-2 text-sm font-semibold text-white shadow-md">
          <span>Hay una versión nueva</span>
          <button
            type="button"
            onClick={applyUpdate}
            className="min-h-[44px] rounded-full bg-white px-4 text-violet-700"
          >
            Actualizar
          </button>
        </div>
      )}
    </div>
  );
}
