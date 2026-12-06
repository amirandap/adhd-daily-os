/**
 * Cola offline de completar/descompletar tareas.
 *
 * Solo se encolan acciones de tareas (idempotentes por día en el backend).
 * Canjes/compras NUNCA se encolan: es flujo de dinero.
 *
 * Semántica:
 *  - Clave de idempotencia: `taskId|día-local|acción`. Repetir la misma acción = dedupe.
 *  - Acción opuesta sobre la misma tarea y día cancela ambas (complete + uncomplete = nada).
 *  - Expira a las 24 h; al reenviar solo se envían items del día local actual.
 *  - Orden: el de encolado (FIFO), secuencial. Un fallo de red detiene el reenvío.
 *  - 409 (ya completada / no completada) = éxito; otro 4xx = se descarta y se refresca del servidor.
 */

export type OfflineAction = 'complete' | 'uncomplete';

export interface OfflineQueueItem {
  key: string;
  action: OfflineAction;
  taskId: string;
  taskName: string;
  /** Monedas base de la tarea (para el rollback/ajuste optimista de stats). */
  coins: number;
  difficultyFeedback?: 'angry' | 'neutral' | 'happy';
  /** Día local YYYY-MM-DD en que el niño hizo la acción. */
  day: string;
  queuedAt: number;
  /** Identidad (id del niño/usuario) a la que pertenece: no se reenvía bajo otra sesión. */
  scope: string;
}

export const MAX_AGE_MS = 24 * 60 * 60 * 1000;

export type EnqueueInput = Omit<OfflineQueueItem, 'key' | 'queuedAt'>;
export type EnqueueResult = 'queued' | 'deduped' | 'cancelled';

export const queueKey = (taskId: string, day: string, action: OfflineAction): string =>
  `${taskId}|${day}|${action}`;

const opposite = (a: OfflineAction): OfflineAction => (a === 'complete' ? 'uncomplete' : 'complete');

export function pruneExpired(items: readonly OfflineQueueItem[], now: number): OfflineQueueItem[] {
  return items.filter(i => now - i.queuedAt <= MAX_AGE_MS);
}

export function enqueueAction(
  items: readonly OfflineQueueItem[],
  input: EnqueueInput,
  now: number
): { items: OfflineQueueItem[]; result: EnqueueResult } {
  const live = pruneExpired(items, now);
  const key = queueKey(input.taskId, input.day, input.action);
  if (live.some(i => i.key === key && i.scope === input.scope)) return { items: live, result: 'deduped' };

  const oppKey = queueKey(input.taskId, input.day, opposite(input.action));
  if (live.some(i => i.key === oppKey && i.scope === input.scope)) {
    return { items: live.filter(i => !(i.key === oppKey && i.scope === input.scope)), result: 'cancelled' };
  }
  return { items: [...live, { ...input, key, queuedAt: now }], result: 'queued' };
}

/** Acción pendiente para una tarea en un día (para pintar el estado optimista). */
export function pendingActionFor(
  items: readonly OfflineQueueItem[], taskId: string, day: string, scope: string
): OfflineAction | null {
  const hit = items.find(i => i.taskId === taskId && i.day === day && i.scope === scope);
  return hit ? hit.action : null;
}

export type DropReason = 'expired' | 'stale_day' | 'rejected';
export type ReplayOutcome =
  | { item: OfflineQueueItem; status: 'sent' }
  | { item: OfflineQueueItem; status: 'dropped'; reason: DropReason };

export interface ReplayResult {
  outcomes: ReplayOutcome[];
  /** Items que siguen en cola (red caída o de otra sesión). */
  remaining: OfflineQueueItem[];
  /** El servidor puede diferir de lo que se pintó: refrescar progreso. */
  needsRefresh: boolean;
  /** Se detuvo por error de red/servidor/auth antes de terminar. */
  interrupted: boolean;
}

function errorStatus(err: unknown): number {
  const s = (err as { status?: unknown } | null)?.status;
  return typeof s === 'number' ? s : 0;
}

/** true = reintentar más tarde (se conserva); false = rechazo definitivo. */
function isTransient(status: number): boolean {
  return status === 0 || status === 401 || status === 403 || status === 408 || status === 429 || status >= 500;
}

/**
 * Reenvía en orden y de uno en uno. `send` debe lanzar un error con `status`
 * (ApiError) si el servidor/red falla. `onOutcome` permite persistir el avance
 * item por item (si la app se cierra a medias, el 409 hace seguro el reintento).
 */
export async function replayQueue(
  items: readonly OfflineQueueItem[],
  send: (item: OfflineQueueItem) => Promise<unknown>,
  ctx: { now: number; day: string; scope: string },
  onOutcome?: (outcome: ReplayOutcome) => void
): Promise<ReplayResult> {
  const outcomes: ReplayOutcome[] = [];
  const remaining: OfflineQueueItem[] = [];
  let needsRefresh = false;
  let interrupted = false;

  const record = (o: ReplayOutcome) => { outcomes.push(o); onOutcome?.(o); };

  for (let idx = 0; idx < items.length; idx++) {
    const item = items[idx];
    if (interrupted || item.scope !== ctx.scope) { remaining.push(item); continue; }
    if (ctx.now - item.queuedAt > MAX_AGE_MS) {
      record({ item, status: 'dropped', reason: 'expired' });
      needsRefresh = true;
      continue;
    }
    if (item.day !== ctx.day) {
      // Reenviarlo hoy lo acreditaría en el día equivocado: se descarta.
      record({ item, status: 'dropped', reason: 'stale_day' });
      needsRefresh = true;
      continue;
    }
    try {
      await send(item);
      record({ item, status: 'sent' });
    } catch (err) {
      const status = errorStatus(err);
      if (status === 409) {
        record({ item, status: 'sent' }); // ya estaba hecho en el servidor
      } else if (isTransient(status)) {
        interrupted = true;
        remaining.push(item);
      } else {
        record({ item, status: 'dropped', reason: 'rejected' });
        needsRefresh = true;
      }
    }
  }
  return { outcomes, remaining, needsRefresh, interrupted };
}

// ─── Almacenamiento (localStorage inyectable) ────────────────────────────────

export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export const STORAGE_KEY = 'chichi:offlineQueue:v1';

function isItem(v: unknown): v is OfflineQueueItem {
  const o = v as Partial<OfflineQueueItem> | null;
  return !!o && typeof o.key === 'string' && typeof o.taskId === 'string' && typeof o.day === 'string'
    && typeof o.queuedAt === 'number' && (o.action === 'complete' || o.action === 'uncomplete')
    && typeof o.scope === 'string';
}

export function createOfflineQueueStore(storage: KeyValueStorage | null, clock: () => number = Date.now) {
  let items: OfflineQueueItem[] = [];
  const listeners = new Set<() => void>();
  let snapshot: readonly OfflineQueueItem[] = items;

  const publish = () => {
    snapshot = items;
    try { storage?.setItem(STORAGE_KEY, JSON.stringify(items)); } catch { /* storage lleno/bloqueado: solo memoria */ }
    listeners.forEach(l => l());
  };

  try {
    const raw = storage?.getItem(STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    items = pruneExpired(Array.isArray(parsed) ? parsed.filter(isItem) : [], clock());
    snapshot = items;
  } catch { items = []; snapshot = items; }

  return {
    getSnapshot: (): readonly OfflineQueueItem[] => snapshot,
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    enqueue(input: EnqueueInput): EnqueueResult {
      const r = enqueueAction(items, input, clock());
      items = r.items;
      publish();
      return r.result;
    },
    /** Quita un item ya resuelto (enviado o descartado). */
    remove(key: string, scope: string) {
      items = items.filter(i => !(i.key === key && i.scope === scope));
      publish();
    },
    clear() { items = []; publish(); },
  };
}

export type OfflineQueueStore = ReturnType<typeof createOfflineQueueStore>;
