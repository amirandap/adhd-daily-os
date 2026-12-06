import { describe, expect, it, vi } from 'vitest';
import {
  MAX_AGE_MS, STORAGE_KEY, createOfflineQueueStore, enqueueAction, pendingActionFor, queueKey, replayQueue,
  type EnqueueInput, type OfflineQueueItem,
} from '../src/services/offlineQueue';

const NOW = 1_700_000_000_000;
const DAY = '2026-01-10';
const base = (over: Partial<EnqueueInput> = {}): EnqueueInput => ({
  action: 'complete', taskId: 't1', taskName: 'Cepillarse', coins: 5, day: DAY, scope: '2', ...over,
});
const fill = (inputs: EnqueueInput[], start = NOW): OfflineQueueItem[] =>
  inputs.reduce<OfflineQueueItem[]>((items, input, i) => enqueueAction(items, input, start + i).items, []);
const err = (status: number) => Object.assign(new Error('x'), { status });
const ctx = { now: NOW + 1000, day: DAY, scope: '2' };

describe('enqueueAction', () => {
  it('encola con clave idempotente taskId|día|acción', () => {
    const { items, result } = enqueueAction([], base(), NOW);
    expect(result).toBe('queued');
    expect(items[0].key).toBe(queueKey('t1', DAY, 'complete'));
  });

  it('deduplica la misma acción del mismo día', () => {
    const first = enqueueAction([], base(), NOW).items;
    const second = enqueueAction(first, base(), NOW + 5);
    expect(second.result).toBe('deduped');
    expect(second.items).toHaveLength(1);
    expect(second.items[0].queuedAt).toBe(NOW);
  });

  it('uncomplete después de complete se cancelan entre sí', () => {
    const queued = enqueueAction([], base(), NOW).items;
    const r = enqueueAction(queued, base({ action: 'uncomplete' }), NOW + 1);
    expect(r.result).toBe('cancelled');
    expect(r.items).toHaveLength(0);
  });

  it('complete después de uncomplete encolado también cancela, y un tercer toque vuelve a encolar', () => {
    let items = enqueueAction([], base({ action: 'uncomplete' }), NOW).items;
    const r = enqueueAction(items, base(), NOW + 1);
    expect(r.result).toBe('cancelled');
    items = enqueueAction(r.items, base(), NOW + 2).items;
    expect(items.map(i => i.action)).toEqual(['complete']);
  });

  it('días y tareas distintas no se cancelan ni deduplican', () => {
    const items = fill([base(), base({ day: '2026-01-11' }), base({ taskId: 't2' })]);
    expect(items).toHaveLength(3);
    expect(pendingActionFor(items, 't2', DAY, '2')).toBe('complete');
    expect(pendingActionFor(items, 't2', DAY, 'otro')).toBeNull();
  });

  it('descarta items con más de 24 h al encolar', () => {
    const old = enqueueAction([], base(), NOW).items;
    const r = enqueueAction(old, base({ taskId: 't2' }), NOW + MAX_AGE_MS + 1);
    expect(r.items.map(i => i.taskId)).toEqual(['t2']);
  });
});

describe('replayQueue', () => {
  it('reenvía en orden de encolado, uno a la vez', async () => {
    const items = fill([base({ taskId: 'a' }), base({ taskId: 'b' }), base({ taskId: 'c', action: 'uncomplete' })]);
    const order: string[] = [];
    let active = 0;
    const send = vi.fn(async (i: OfflineQueueItem) => {
      active++; expect(active).toBe(1);
      order.push(`${i.taskId}:${i.action}`);
      await Promise.resolve(); active--;
    });
    const r = await replayQueue(items, send, ctx);
    expect(order).toEqual(['a:complete', 'b:complete', 'c:uncomplete']);
    expect(r.remaining).toHaveLength(0);
    expect(r.needsRefresh).toBe(false);
  });

  it('trata 409 como éxito (no duplica crédito)', async () => {
    const items = fill([base()]);
    const r = await replayQueue(items, async () => { throw err(409); }, ctx);
    expect(r.outcomes[0].status).toBe('sent');
    expect(r.remaining).toHaveLength(0);
  });

  it('en error de red se detiene y conserva el resto en orden', async () => {
    const items = fill([base({ taskId: 'a' }), base({ taskId: 'b' }), base({ taskId: 'c' })]);
    const send = vi.fn(async (i: OfflineQueueItem) => { if (i.taskId === 'b') throw err(0); });
    const r = await replayQueue(items, send, ctx);
    expect(send).toHaveBeenCalledTimes(2);
    expect(r.interrupted).toBe(true);
    expect(r.remaining.map(i => i.taskId)).toEqual(['b', 'c']);
  });

  it.each([500, 503, 429, 401])('conserva el item ante %i (transitorio)', async status => {
    const r = await replayQueue(fill([base()]), async () => { throw err(status); }, ctx);
    expect(r.remaining).toHaveLength(1);
  });

  it('descarta ante otro 4xx, sigue con el siguiente y pide refrescar', async () => {
    const items = fill([base({ taskId: 'a' }), base({ taskId: 'b' })]);
    const send = vi.fn(async (i: OfflineQueueItem) => { if (i.taskId === 'a') throw err(400); });
    const r = await replayQueue(items, send, ctx);
    expect(r.outcomes.map(o => o.status)).toEqual(['dropped', 'sent']);
    expect(r.needsRefresh).toBe(true);
    expect(r.remaining).toHaveLength(0);
  });

  it('descarta items expirados sin enviarlos', async () => {
    const items = fill([base()]);
    const send = vi.fn();
    const r = await replayQueue(items, send, { ...ctx, now: NOW + MAX_AGE_MS + 10 });
    expect(send).not.toHaveBeenCalled();
    expect(r.outcomes[0]).toMatchObject({ status: 'dropped', reason: 'expired' });
  });

  it('descarta items de un día anterior (no acreditar en el día equivocado)', async () => {
    const items = fill([base({ day: '2026-01-09' })]);
    const send = vi.fn();
    const r = await replayQueue(items, send, ctx);
    expect(send).not.toHaveBeenCalled();
    expect(r.outcomes[0]).toMatchObject({ status: 'dropped', reason: 'stale_day' });
  });

  it('no envía items de otra sesión y los conserva', async () => {
    const items = fill([base({ scope: '9' })]);
    const send = vi.fn();
    const r = await replayQueue(items, send, ctx);
    expect(send).not.toHaveBeenCalled();
    expect(r.remaining).toHaveLength(1);
  });

  it('reporta cada resultado a onOutcome para persistir el avance', async () => {
    const seen: string[] = [];
    await replayQueue(fill([base({ taskId: 'a' }), base({ taskId: 'b' })]), async () => undefined, ctx, o => seen.push(o.item.taskId));
    expect(seen).toEqual(['a', 'b']);
  });
});

describe('createOfflineQueueStore', () => {
  const memory = () => {
    const data = new Map<string, string>();
    return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
  };

  it('persiste y recarga la cola, ignorando basura y expirados', () => {
    const storage = memory();
    const store = createOfflineQueueStore(storage, () => NOW);
    store.enqueue(base());
    expect(createOfflineQueueStore(storage, () => NOW + 1).getSnapshot()).toHaveLength(1);
    expect(createOfflineQueueStore(storage, () => NOW + MAX_AGE_MS + 1).getSnapshot()).toHaveLength(0);
    storage.setItem(STORAGE_KEY, '{no es json');
    expect(createOfflineQueueStore(storage, () => NOW).getSnapshot()).toEqual([]);
  });

  it('notifica a los suscriptores y remove() quita el item', () => {
    const store = createOfflineQueueStore(null, () => NOW);
    const listener = vi.fn();
    store.subscribe(listener);
    store.enqueue(base());
    store.remove(queueKey('t1', DAY, 'complete'), '2');
    expect(listener).toHaveBeenCalledTimes(2);
    expect(store.getSnapshot()).toHaveLength(0);
  });
});
