/**
 * Tests del decay nocturno de precios de premios
 * (`src/jobs/dailyPriceAdjustment.ts` → `runDailyAdjustmentForChild`).
 *
 * El pool de MySQL está MOCKEADO. Estos tests jamás tocan una base real —
 * ver el guard en `tests/setup.ts`.
 *
 * Regla del sistema: el ×1.5 sube el precio en el momento del canje
 * (routes/rewards.ts) y este cron hace el ÷1.5 inverso si el premio NO se
 * canjeó en las últimas 24 h, con piso en `base_cost`.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Mocks de I/O ──────────────────────────────────────────────────────────
const execute = vi.fn();
const connExecute = vi.fn();
const getConnection = vi.fn();

vi.mock('../src/services/mysql.js', () => ({
  pool: {
    execute: (...args: unknown[]) => execute(...args),
    getConnection: (...args: unknown[]) => getConnection(...args),
  },
}));

vi.mock('../src/utils/cache.js', () => ({
  invalidateTableCache: vi.fn(),
}));

const { runDailyAdjustmentForChild } = await import('../src/jobs/dailyPriceAdjustment.js');

// ── Helpers ───────────────────────────────────────────────────────────────

interface RewardFixture {
  id: string;
  child_id: number;
  cost: number;
  base_cost: number | null;
  last_price_change: string | null;
}

const CONFIG = {
  child_id: 2,
  enabled: 1,
  rewards_enabled: 1,
  lookback_days: 7,
  weight_completion: 0.7,
  weight_difficulty: 0.3,
  weight_redemption: 1.0,
  completion_threshold_low: 0.3,
  completion_threshold_high: 0.8,
  reward_threshold_low: 0.1,
  reward_threshold_high: 0.5,
  min_multiplier: 0.5,
  max_multiplier: 2.0,
  max_daily_change: 0.2,
  cooldown_days: 3,
  cooldown_strength: 0.1,
  idle_boost_after_days: 5,
  idle_boost_strength: 0.05,
  cron_expression: '0 0 * * *',
  cron_timezone: 'America/Santo_Domingo',
};

/**
 * Enruta las queries del job por su SQL. Sin tareas (lista vacía) para
 * aislar la rama de premios.
 */
function wireDb(opts: { rewards: RewardFixture[]; redeemedLast24h: boolean }) {
  execute.mockImplementation(async (sql: string) => {
    if (/FROM tasks WHERE child_id/i.test(sql)) return [[], []];
    if (/FROM rewards WHERE child_id/i.test(sql)) return [opts.rewards, []];
    if (/COUNT\(\*\) AS cnt/i.test(sql)) {
      return [[{ cnt: opts.redeemedLast24h ? 1 : 0 }], []];
    }
    return [{ affectedRows: 1 }, []];
  });

  getConnection.mockImplementation(async () => ({
    beginTransaction: vi.fn(),
    execute: connExecute.mockResolvedValue([{ affectedRows: 1 }, []]),
    commit: vi.fn(),
    rollback: vi.fn(),
    release: vi.fn(),
  }));
}

/** Extrae el `cost` del UPDATE de precio ejecutado dentro de la transacción. */
function costWrittenInTransaction(): number | undefined {
  const call = connExecute.mock.calls.find(([sql]) =>
    /UPDATE rewards SET cost/i.test(String(sql))
  );
  return call ? (call[1] as unknown[])[0] as number : undefined;
}

/** Cualquier UPDATE del precio, dentro o fuera de transacción. */
function anyPriceUpdateHappened(): boolean {
  const inTx = connExecute.mock.calls.some(([sql]) => /UPDATE rewards SET cost/i.test(String(sql)));
  const outTx = execute.mock.calls.some(([sql]) => /UPDATE rewards SET cost/i.test(String(sql)));
  return inTx || outTx;
}

beforeEach(() => {
  execute.mockReset();
  connExecute.mockReset();
  getConnection.mockReset();
});

// ── Tests ─────────────────────────────────────────────────────────────────

describe('decay nocturno ÷1.5 de premios', () => {
  it('NO decae un premio que fue canjeado en las últimas 24 h', async () => {
    // El ×1.5 ya se aplicó al canjear; decaer acá desharía el anti-binge
    // esa misma noche y Chichi podría volver a canjearlo al precio viejo.
    wireDb({
      rewards: [{ id: 'youtube', child_id: 2, cost: 30, base_cost: 10, last_price_change: null }],
      redeemedLast24h: true,
    });

    const out = await runDailyAdjustmentForChild(CONFIG as never);

    expect(anyPriceUpdateHappened()).toBe(false);
    expect(out.changed).toBe(0);
  });

  it('divide entre 1.5 un premio no canjeado: 30 → 20 (base 10)', async () => {
    wireDb({
      rewards: [{ id: 'youtube', child_id: 2, cost: 30, base_cost: 10, last_price_change: null }],
      redeemedLast24h: false,
    });

    await runDailyAdjustmentForChild(CONFIG as never);

    expect(costWrittenInTransaction()).toBe(20);
  });

  it('nunca baja por debajo de base_cost: 12 → 10, no 8', async () => {
    // round(12 / 1.5) = 8, pero el piso es base_cost = 10.
    wireDb({
      rewards: [{ id: 'youtube', child_id: 2, cost: 12, base_cost: 10, last_price_change: null }],
      redeemedLast24h: false,
    });

    await runDailyAdjustmentForChild(CONFIG as never);

    expect(costWrittenInTransaction()).toBe(10);
  });

  it('no toca un premio que ya está en su base_cost', async () => {
    wireDb({
      rewards: [{ id: 'youtube', child_id: 2, cost: 10, base_cost: 10, last_price_change: null }],
      redeemedLast24h: false,
    });

    await runDailyAdjustmentForChild(CONFIG as never);

    expect(anyPriceUpdateHappened()).toBe(false);
  });

  it('no toca un premio con base_cost = 0 (premio gratis)', async () => {
    // Sin base no hay precio de referencia: dividir daría 0 o negativo.
    wireDb({
      rewards: [{ id: 'gratis', child_id: 2, cost: 0, base_cost: 0, last_price_change: null }],
      redeemedLast24h: false,
    });

    const out = await runDailyAdjustmentForChild(CONFIG as never);

    expect(anyPriceUpdateHappened()).toBe(false);
    expect(out.changed).toBe(0);
  });

  it('deja el precio EXACTAMENTE en base_cost tras suficientes noches (converge, no oscila)', async () => {
    // Simula noche a noche partiendo del cap (3× base) hasta estabilizar.
    let cost = 30;
    const base = 10;
    for (let night = 0; night < 10; night++) {
      wireDb({
        rewards: [{ id: 'youtube', child_id: 2, cost, base_cost: base, last_price_change: null }],
        redeemedLast24h: false,
      });
      connExecute.mockReset();
      await runDailyAdjustmentForChild(CONFIG as never);
      const written = costWrittenInTransaction();
      if (written === undefined) break; // ya no hay cambios: convergió
      cost = written;
      expect(cost).toBeGreaterThanOrEqual(base);
    }
    expect(cost).toBe(base);
  });

  it('inicializa un premio con cost corrupto (0) devolviéndolo a base_cost', async () => {
    wireDb({
      rewards: [{ id: 'roto', child_id: 2, cost: 0, base_cost: 25, last_price_change: null }],
      redeemedLast24h: false,
    });

    const out = await runDailyAdjustmentForChild(CONFIG as never);

    const init = execute.mock.calls.find(([sql]) =>
      /UPDATE rewards SET cost = \?, base_cost = \?/i.test(String(sql))
    );
    expect(init).toBeDefined();
    expect((init![1] as unknown[])[0]).toBe(25);
    expect(out.changed).toBe(1);
  });

  it('un premio que falla no aborta el procesamiento de los demás', async () => {
    // Aislamiento de errores: el catch por-premio existe justamente para que
    // un dato corrupto no congele los precios de toda la tienda.
    const rewards: RewardFixture[] = [
      { id: 'malo', child_id: 2, cost: 30, base_cost: 10, last_price_change: null },
      { id: 'bueno', child_id: 2, cost: 30, base_cost: 10, last_price_change: null },
    ];
    wireDb({ rewards, redeemedLast24h: false });

    let first = true;
    getConnection.mockImplementation(async () => {
      if (first) {
        first = false;
        throw new Error('conexión caída');
      }
      return {
        beginTransaction: vi.fn(),
        execute: connExecute.mockResolvedValue([{ affectedRows: 1 }, []]),
        commit: vi.fn(),
        rollback: vi.fn(),
        release: vi.fn(),
      };
    });
    vi.spyOn(console, 'error').mockImplementation(() => {});

    const out = await runDailyAdjustmentForChild(CONFIG as never);

    expect(costWrittenInTransaction()).toBe(20); // el segundo sí se ajustó
    expect(out.changed).toBe(1);
  });

  it('no toca los premios cuando rewards_enabled = 0', async () => {
    wireDb({
      rewards: [{ id: 'youtube', child_id: 2, cost: 30, base_cost: 10, last_price_change: null }],
      redeemedLast24h: false,
    });

    await runDailyAdjustmentForChild({ ...CONFIG, rewards_enabled: 0 } as never);

    expect(anyPriceUpdateHappened()).toBe(false);
  });

  it('el decay consulta las redenciones SCOPEADAS por child_id (multi-tenant)', async () => {
    // Sin el filtro por niño, el canje de un hermano congelaría el precio del otro.
    wireDb({
      rewards: [{ id: 'youtube', child_id: 2, cost: 30, base_cost: 10, last_price_change: null }],
      redeemedLast24h: false,
    });

    await runDailyAdjustmentForChild(CONFIG as never);

    const check = execute.mock.calls.find(([sql]) => /COUNT\(\*\) AS cnt/i.test(String(sql)));
    expect(check).toBeDefined();
    expect(String(check![0])).toMatch(/child_id = \?/);
    expect(check![1]).toEqual(['youtube', 2]);
  });
});
