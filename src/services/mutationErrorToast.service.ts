/**
 * mutationErrorToast.service.ts
 * Pub/sub mínimo para notificar errores de mutations de React Query a un
 * banner global (MutationErrorToast). No es un sistema de notificaciones
 * completo — solo lo necesario para que el admin vea si un Guardar/Eliminar
 * falló.
 */

type Listener = (message: string) => void;

let listeners: Listener[] = [];

export const mutationErrorToast = {
  notify(message: string): void {
    listeners.forEach((listener) => listener(message));
  },
  subscribe(listener: Listener): () => void {
    listeners = [...listeners, listener];
    return () => {
      listeners = listeners.filter((l) => l !== listener);
    };
  },
};
