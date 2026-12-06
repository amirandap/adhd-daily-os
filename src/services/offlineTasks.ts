/**
 * Integra la cola offline (offlineQueue.ts) con React Query: encolar cuando no
 * hay red, pintar el estado optimista y reenviar al reconectar. Solo tareas;
 * canjes no se encolan (ver `NEEDS_CONNECTION_MESSAGE`).
 */
import type { QueryClient } from '@tanstack/react-query';
import { ApiService } from '../core/services/api.service';
import { queryKeys } from '../config/queryClient';
import { ApiError } from './apiFetch';
import { trackEvent } from '../utils/analytics';
import { Logger } from '../utils/logger';
import type { CompleteTaskResponse, DifficultyFeedback, ProgressRecord, UserStats } from '../models';
import {
  createOfflineQueueStore, replayQueue, type EnqueueResult, type OfflineAction, type OfflineQueueItem,
} from './offlineQueue';

export const NEEDS_CONNECTION_MESSAGE = 'Necesitas conexión para canjear. ¡Tus monedas te esperan!';
export const SAVED_OFFLINE_MESSAGE = 'Guardado, se enviará al reconectar';

function safeLocalStorage(): Storage | null {
  try { return window.localStorage; } catch { return null; }
}

export const offlineQueueStore = createOfflineQueueStore(typeof window === 'undefined' ? null : safeLocalStorage());

/** Día local YYYY-MM-DD. */
export const localDayKey = (d: Date = new Date()): string => d.toLocaleDateString('en-CA');

/** Identidad actual (id de usuario/niño en authUser); items de otra sesión no se reenvían. */
export function currentScope(): string {
  try {
    const raw = safeLocalStorage()?.getItem('authUser');
    const u = raw ? (JSON.parse(raw) as { id?: unknown; childId?: unknown }) : null;
    return String(u?.childId ?? u?.id ?? 'anon');
  } catch { return 'anon'; }
}

/** Fallo de red (sin respuesta del servidor): lo único que se encola. */
export function isNetworkError(err: unknown): boolean {
  return err instanceof ApiError && err.status === 0;
}

type ProgressMap = Record<string, ProgressRecord>;

function adjustStats(qc: QueryClient, coinsDelta: number, tasksDelta: number) {
  qc.setQueryData<UserStats>(queryKeys.userStats, old => old ? {
    ...old,
    availableCoins: old.availableCoins + coinsDelta,
    totalCoins: old.totalCoins + coinsDelta,
    tasksCompleted: Math.max(0, (old.tasksCompleted || 0) + tasksDelta),
  } : old);
}

/**
 * Encola la acción y deja la UI como si ya se hubiera enviado (la mutación ya
 * hizo rollback por el error de red). Devuelve una respuesta compatible con la
 * de complete para que la celebración funcione igual.
 */
export function queueOfflineTaskAction(
  qc: QueryClient,
  input: { action: OfflineAction; taskId: string; taskName: string; coins: number; difficultyFeedback?: DifficultyFeedback }
): CompleteTaskResponse {
  const result: EnqueueResult = offlineQueueStore.enqueue({
    ...input, day: localDayKey(), scope: currentScope(),
  });
  if (result !== 'deduped') {
    const { action, taskId, coins, difficultyFeedback } = input;
    qc.setQueryData<ProgressMap>(queryKeys.todayProgress, old => {
      const { [taskId]: _prev, ...rest } = old ?? {};
      return action === 'complete'
        ? { ...rest, [taskId]: { taskId, completed: true, completedAt: new Date().toISOString(), coinsEarned: coins, difficultyFeedback } }
        : rest;
    });
    adjustStats(qc, action === 'complete' ? coins : -coins, action === 'complete' ? 1 : -1);
  }
  return {
    data: { taskId: input.taskId, completed: true, completedAt: new Date().toISOString(), coinsEarned: input.coins, difficultyFeedback: input.difficultyFeedback },
    consistencyBonus: 0,
    consistencyLabel: null,
  };
}

function sendItem(item: OfflineQueueItem): Promise<unknown> {
  return item.action === 'complete'
    ? ApiService.Tasks.complete(item.taskId, item.taskName, item.coins, item.difficultyFeedback)
    : ApiService.Progress.uncompleteTask(item.taskId, item.taskName, item.coins);
}

let replaying = false;

/** Reenvía la cola (no reentrante). Seguro de llamar en `online`, foco o al montar. */
export async function replayOfflineQueue(qc: QueryClient): Promise<void> {
  if (replaying || offlineQueueStore.getSnapshot().length === 0) return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  replaying = true;
  const scope = currentScope();
  try {
    const result = await replayQueue(
      offlineQueueStore.getSnapshot(), sendItem,
      { now: Date.now(), day: localDayKey(), scope },
      o => offlineQueueStore.remove(o.item.key, scope),
    );
    const sent = result.outcomes.filter(o => o.status === 'sent').length;
    if (sent > 0) trackEvent({ name: 'offline_queue_replayed', props: { count: sent } });
    if (result.outcomes.length > 0) {
      void qc.invalidateQueries({ queryKey: queryKeys.todayProgress });
      void qc.invalidateQueries({ queryKey: queryKeys.userStats });
      void qc.invalidateQueries({ queryKey: queryKeys.taskConsistency });
      void qc.invalidateQueries({ queryKey: queryKeys.rewards });
    }
  } catch (err) {
    Logger.warn('Offline queue replay failed', err);
  } finally {
    replaying = false;
  }
}
