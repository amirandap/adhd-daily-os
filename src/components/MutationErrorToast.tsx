import { useEffect, useRef, useState } from 'react';
import { mutationErrorToast } from '../services/mutationErrorToast.service';

interface ToastItem {
  id: number;
  message: string;
  isLeaving: boolean;
}

const AUTO_DISMISS_MS = 5000;
const TRANSITION_MS = 200;

/**
 * Banner global de errores de mutations (Guardar/Eliminar/etc). Alimentado
 * por el onError centralizado del MutationCache en config/queryClient.ts —
 * no hay que tocar cada mutation individualmente para que su error sea visible.
 */
export function MutationErrorToast() {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [mountedIds, setMountedIds] = useState<number[]>([]);
  const timersRef = useRef<ReturnType<typeof setTimeout>[]>([]);

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      timers.forEach(clearTimeout);
      timers.length = 0;
    };
  }, []);

  useEffect(() => {
    return mutationErrorToast.subscribe((message) => {
      const id = Date.now() + Math.random();
      setToasts((prev) => [...prev, { id, message, isLeaving: false }]);

      const track = (timer: ReturnType<typeof setTimeout>) => {
        timersRef.current.push(timer);
      };

      track(
        setTimeout(() => {
          setMountedIds((prev) => [...prev, id]);
        }, 20)
      );

      track(
        setTimeout(() => {
          setToasts((prev) => prev.map((t) => (t.id === id ? { ...t, isLeaving: true } : t)));
          track(
            setTimeout(() => {
              setToasts((prev) => prev.filter((t) => t.id !== id));
              setMountedIds((prev) => prev.filter((mountedId) => mountedId !== id));
            }, TRANSITION_MS)
          );
        }, AUTO_DISMISS_MS)
      );
    });
  }, []);

  const dismiss = (id: number) => {
    setToasts((prev) => prev.map((t) => (t.id === id ? { ...t, isLeaving: true } : t)));
    timersRef.current.push(
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
        setMountedIds((prev) => prev.filter((mountedId) => mountedId !== id));
      }, TRANSITION_MS)
    );
  };

  return (
    <div
      className="fixed top-4 right-4 z-[100] flex flex-col gap-2 pointer-events-none"
      role="region"
      aria-label="Errores"
      aria-live="assertive"
      aria-atomic="false"
    >
      {toasts.map((toast) => {
        const isShown = mountedIds.includes(toast.id) && !toast.isLeaving;
        return (
          <div
            key={toast.id}
            className={`pointer-events-auto max-w-sm bg-red-500 text-white rounded-xl shadow-lg px-4 py-3 flex items-start gap-2 transition-all ease-out ${
              isShown ? 'opacity-100 translate-y-0 scale-100' : 'opacity-0 -translate-y-2 scale-95'
            }`}
            style={{ transitionDuration: `${TRANSITION_MS}ms` }}
          >
            <span className="text-lg leading-none" aria-hidden="true">
              ⚠️
            </span>
            <p className="text-sm font-semibold leading-snug flex-1">{toast.message}</p>
            <button
              type="button"
              onClick={() => dismiss(toast.id)}
              className="text-white/80 hover:text-white font-bold leading-none"
              aria-label="Cerrar"
            >
              ×
            </button>
          </div>
        );
      })}
    </div>
  );
}
