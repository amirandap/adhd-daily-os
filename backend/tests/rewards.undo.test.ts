/**
 * Tests de "Deshacer compra" (`POST /api/rewards/redemptions/:id/undo`).
 *
 * Se monta el router real con supertest y una base en memoria que entiende
 * las queries de /redeem y del deshacer (con transacción simulada por snapshot).
 * Nada toca MySQL (ver tests/setup.ts).
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import express from 'express';
import request from 'supertest';

// ── Base en memoria ───────────────────────────────────────────────────────

interface LogRow {
  id: number;
  child_id: number;
  type: string;
  action: string;
  reward_id: string | null;
  reward_name: string;
  coins_change: number;
  tsMs: number;
}

interface PriceHistory { id: number; old_cost: number; new_cost: number }

const CHILD_ID = 2;
const OTHER_CHILD_ID = 3;
const ORG = 'org-1';
const WINDOW_MS = 30_000;

let rows: LogRow[];
let nextId: number;
let reward: { id: string; name: string; cost: number; ha_action: string | null };
let limits: { daily: number | null };
let priceHistory: PriceHistory | null;
let spikeOnRedeem: boolean;
const childOrg: Record<number, string> = { [CHILD_ID]: ORG, [OTHER_CHILD_ID]: 'org-2' };

const balanceOf = (childId: number) =>
  rows.filter(r => r.child_id === childId).reduce((s, r) => s + r.coins_change, 0);

const isRedeemDebit = (r: LogRow, childId: number) =>
  r.child_id === childId && r.reward_id === reward.id && r.type === 'reward' && r.action === 'redeem' && r.coins_change < 0;

const connectionExecuteSpy: { impl: (sql: string, params?: unknown[]) => Promise<unknown> } = {
  impl: (sql, params) => connectionExecute(sql, params),
};

const sqlToMs = (value: unknown) => Date.parse(`${String(value).replace(' ', 'T')}Z`);

const connectionExecute = async (sql: string, params: unknown[] = []): Promise<unknown> => {
  if (/FROM children WHERE id = \? FOR UPDATE/i.test(sql)) return [[{ id: params[0] }], []];
  if (/^\s*INSERT INTO activity_log[^]*'redeem'/i.test(sql)) {
    // [childId, rewardId, rewardName, coinsChange, ts, ts]
    const id = nextId++;
    rows.push({
      id, child_id: Number(params[0]), type: 'reward', action: 'redeem', reward_id: String(params[1]),
      reward_name: String(params[2]), coins_change: Number(params[3]), tsMs: Date.now(),
    });
    return [{ affectedRows: 1, insertId: id }, []];
  }
  if (/^\s*SELECT id, reward_id, reward_name, coins_change, timestamp\s+FROM activity_log/i.test(sql)) {
    // /unclaim: [id, childId]
    const [id, childId] = params as [number, number];
    const row = rows.find(r => r.id === id && r.child_id === childId && r.type === 'reward' && r.action === 'redeem');
    return [row ? [{
      id: row.id, reward_id: row.reward_id, reward_name: row.reward_name,
      coins_change: row.coins_change, timestamp: new Date(row.tsMs),
    }] : [], []];
  }
  if (/FROM activity_log a\s+JOIN children/i.test(sql)) {
    const [, id, childId, org] = params as [string, number, number, string | undefined];
    const row = rows.find(r => r.id === id && r.child_id === childId && r.type === 'reward' && r.action === 'redeem');
    if (!row || (org !== undefined && childOrg[childId] !== org)) return [[], []];
    return [[{
      id: row.id,
      reward_id: row.reward_id,
      reward_name: row.reward_name,
      coins_change: row.coins_change,
      timestamp: new Date(row.tsMs),
      elapsed_ms: Date.now() - row.tsMs,
      ha_action: reward.ha_action,
    }], []];
  }
  if (/^DELETE FROM activity_log/i.test(sql)) {
    const [id, childId] = params as [number, number];
    const before = rows.length;
    rows = rows.filter(r => !(r.id === id && r.child_id === childId && r.action === 'redeem'));
    return [{ affectedRows: before - rows.length }, []];
  }
  if (/FROM reward_price_history/i.test(sql) && /^SELECT/i.test(sql)) {
    return [priceHistory ? [priceHistory] : [], []];
  }
  if (/^SELECT cost FROM rewards/i.test(sql)) return [[{ cost: reward.cost }], []];
  if (/^UPDATE rewards SET cost/i.test(sql)) {
    reward.cost = Number(params[0]);
    return [{ affectedRows: 1 }, []];
  }
  if (/^DELETE FROM reward_price_history/i.test(sql)) {
    priceHistory = null;
    return [{ affectedRows: 1 }, []];
  }
  if (/^INSERT INTO activity_log/i.test(sql)) {
    const [childId, action, rewardId, rewardName] = params as [number, string, string | null, string];
    rows.push({
      id: nextId++, child_id: childId, type: 'reward', action,
      reward_id: rewardId, reward_name: rewardName, coins_change: 0, tsMs: Date.now(),
    });
    return [{ affectedRows: 1 }, []];
  }
  if (/SUM\(coins_change\), 0\) AS balance/i.test(sql)) {
    return [[{ balance: balanceOf(params[0] as number) }], []];
  }
  return poolExecute(sql, params);
};

const poolExecute = async (sql: string, params: unknown[] = []) => {
  if (/SELECT daily_redeem_limit/i.test(sql)) {
    return [[{ daily_redeem_limit: limits.daily, weekly_redeem_limit: null, global_redeem_limit: null, unlock_windows: null }], []];
  }
  if (/COUNT\(\*\) AS cnt/i.test(sql)) {
    const childId = params[1] as number;
    if (/action = 'redeem'/i.test(sql)) {
      // Cooldown: `timestamp > ?` con el corte en UTC (hora JS).
      const cutoff = sqlToMs(params[2]);
      return [[{ cnt: rows.filter(r => isRedeemDebit(r, childId) && r.tsMs > cutoff).length }], []];
    }
    if (/timestamp < \?/i.test(sql)) {
      // Límite diario: ventana [startUtc, endUtc) del día local.
      return [[{ cnt: rows.filter(r => isRedeemDebit(r, childId) && r.tsMs >= sqlToMs(params[2]) && r.tsMs < sqlToMs(params[3])).length }], []];
    }
    return [[{ cnt: 0 }], []];
  }
  if (/pricing_enabled/i.test(sql)) {
    return [[{ cost: reward.cost, base_cost: 10, pricing_enabled: spikeOnRedeem ? 1 : 0 }], []];
  }
  if (/^UPDATE rewards\s+SET cost = LEAST/i.test(sql)) {
    reward.cost = Math.min(Math.round(reward.cost * 1.5), 30);
    return [{ affectedRows: 1 }, []];
  }
  if (/INSERT INTO reward_price_history/i.test(sql)) {
    priceHistory = { id: 1, old_cost: Number(params[2]), new_cost: Number(params[3]) };
    return [{ affectedRows: 1 }, []];
  }
  return [[], []];
};

vi.mock('../src/services/database.js', () => ({
  TABLES: { REWARDS: 'rewards', ACTIVITY_LOG: 'activity_log', CHILD_STATS: 'child_stats' },
  getAllRecords: vi.fn(async () => [{ fields: { tasks_completed: 0, current_streak: 0 } }]),
  findRecordsByField: vi.fn(async () => [
    { id: 'rec', fields: { id: reward.id, name: reward.name, cost: reward.cost, ha_action: reward.ha_action } },
  ]),
  createRecord: vi.fn(async (_table: string, data: Record<string, unknown>) => {
    const id = nextId++;
    rows.push({
      id,
      child_id: Number(data.child_id ?? CHILD_ID),
      type: String(data.type),
      action: String(data.action),
      reward_id: String(data.reward_id),
      reward_name: String(data.reward_name),
      coins_change: Number(data.coins_change),
      tsMs: Date.now(),
    });
    return { id: String(id), fields: data };
  }),
  updateRecord: vi.fn(),
  deleteRecord: vi.fn(),
  sumField: vi.fn(async (_t: string, _f: string, where: { child_id: number }) => balanceOf(where.child_id)),
  pool: {
    execute: (...args: [string, unknown[]?]) => poolExecute(...args),
    getConnection: async () => {
      let snapshot: { rows: LogRow[]; priceHistory: PriceHistory | null; cost: number } | null = null;
      return {
        beginTransaction: async () => {
          snapshot = { rows: rows.map(r => ({ ...r })), priceHistory: priceHistory && { ...priceHistory }, cost: reward.cost };
        },
        commit: async () => { snapshot = null; },
        rollback: async () => {
          if (snapshot) {
            rows = snapshot.rows;
            priceHistory = snapshot.priceHistory;
            reward.cost = snapshot.cost;
          }
          snapshot = null;
        },
        release: () => undefined,
        execute: (sql: string, params?: unknown[]) => connectionExecuteSpy.impl(sql, params),
      };
    },
  },
}));

vi.mock('../src/services/homeassistant.service.js', () => ({
  HomeAssistantService: { executeAction: vi.fn(async () => true) },
}));

vi.mock('../src/middleware/auth.js', () => ({
  requireParentOrg: (req: express.Request, _res: express.Response, next: express.NextFunction) => {
    req.organizationId = ORG;
    next();
  },
}));

vi.mock('../src/middleware/rateLimiters.js', () => ({
  strictLimiter: (_req: unknown, _res: unknown, next: () => void) => next(),
  standardLimiter: (_req: unknown, _res: unknown, next: () => void) => next(),
  authLimiter: (_req: unknown, _res: unknown, next: () => void) => next(),
}));

vi.mock('../src/services/rewardPrerequisites.js', () => ({
  getRewardPrerequisiteStatus: vi.fn(async (_childId: number, rewardId: string) => ({
    rewardId, eligible: true, requirements: [], missing: [],
  })),
}));

vi.mock('../src/services/routine.js', async importOriginal => {
  const actual = await importOriginal<typeof import('../src/services/routine.js')>();
  return { ...actual, assertRoutineRewardAccess: vi.fn(async () => undefined) };
});

const rewardsRouter = (await import('../src/routes/rewards.js')).default;

// ── App de prueba ─────────────────────────────────────────────────────────

const appFor = (childId: number, organizationId?: string) => {
  const a = express();
  a.use(express.json());
  a.use((req, _res, next) => {
    req.childId = childId;
    req.organizationId = organizationId;
    next();
  });
  a.use('/api/rewards', rewardsRouter);
  return a;
};

const app = appFor(CHILD_ID, ORG);
const redeem = () => request(app).post(`/api/rewards/${reward.id}/redeem`).send({});
const undo = (id: number, a: express.Express = app) =>
  request(a).post(`/api/rewards/redemptions/${id}/undo`).send({});

// El cooldown en memoria es un Map de módulo que sobrevive entre tests: el
// reloj simulado solo avanza (cada test arranca una hora después del anterior).
let clock = new Date('2026-09-01T12:00:00Z').getTime();

beforeEach(() => {
  rows = [{
    id: 1, child_id: CHILD_ID, type: 'task', action: 'complete', reward_id: null,
    reward_name: '', coins_change: 100, tsMs: 0,
  }];
  nextId = 100;
  reward = { id: 'helado', name: 'Helado', cost: 10, ha_action: null };
  limits = { daily: null };
  priceHistory = null;
  spikeOnRedeem = false;
  vi.useFakeTimers({ toFake: ['Date'] });
  clock += 60 * 60 * 1000;
  vi.setSystemTime(clock);
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
});

const advance = (ms: number) => {
  clock += ms;
  vi.setSystemTime(clock);
};

// ── Tests ─────────────────────────────────────────────────────────────────

describe('POST /:id/redeem — oferta de deshacer', () => {
  it('devuelve el id del canje y la ventana de gracia', async () => {
    const res = await redeem();

    expect(res.status).toBe(200);
    expect(res.body.undo).toEqual({ redemptionId: expect.any(Number), windowSeconds: 30 });
  });

  it('no ofrece deshacer en premios con acción de Home Assistant', async () => {
    reward.ha_action = JSON.stringify({ type: 'service', service: 'light.turn_on' });

    const res = await redeem();

    expect(res.status).toBe(200);
    expect(res.body.undo).toBeNull();
  });
});

describe('POST /redemptions/:id/undo', () => {
  it('éxito: devuelve las monedas exactas y deja auditoría undo_redeem', async () => {
    const { body } = await redeem();
    expect(balanceOf(CHILD_ID)).toBe(90);

    const res = await undo(body.undo.redemptionId);

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ coinsRefunded: 10, coinsRemaining: 100 });
    expect(balanceOf(CHILD_ID)).toBe(100);
    expect(rows.some(r => r.action === 'redeem')).toBe(false);
    const audit = rows.filter(r => r.action === 'undo_redeem');
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({ child_id: CHILD_ID, reward_id: 'helado', coins_change: 0 });
  });

  it('ventana expirada: 409 REDEMPTION_UNDO_EXPIRED y no toca nada', async () => {
    const { body } = await redeem();
    advance(WINDOW_MS + 1);

    const res = await undo(body.undo.redemptionId);

    expect(res.status).toBe(409);
    expect(res.body.code).toBe('REDEMPTION_UNDO_EXPIRED');
    expect(balanceOf(CHILD_ID)).toBe(90);
    expect(rows.filter(r => r.action === 'redeem')).toHaveLength(1);
  });

  it('justo dentro de la ventana todavía se puede deshacer', async () => {
    const { body } = await redeem();
    advance(WINDOW_MS - 1);

    const res = await undo(body.undo.redemptionId);

    expect(res.status).toBe(200);
  });

  it('doble deshacer: el segundo es 404 y las monedas se devuelven una sola vez', async () => {
    const { body } = await redeem();

    const first = await undo(body.undo.redemptionId);
    const second = await undo(body.undo.redemptionId);

    expect(first.status).toBe(200);
    expect(second.status).toBe(404);
    expect(second.body.code).toBe('REDEMPTION_NOT_FOUND');
    expect(balanceOf(CHILD_ID)).toBe(100);
    expect(rows.filter(r => r.action === 'undo_redeem')).toHaveLength(1);
  });

  it('doble toque simultáneo: exactamente uno gana', async () => {
    const { body } = await redeem();

    const [a, b] = await Promise.all([undo(body.undo.redemptionId), undo(body.undo.redemptionId)]);

    expect([a.status, b.status].sort()).toEqual([200, 404]);
    expect(balanceOf(CHILD_ID)).toBe(100);
  });

  it('un canje ya devuelto por un padre (fila borrada) responde 404', async () => {
    const { body } = await redeem();
    rows = rows.filter(r => r.action !== 'redeem'); // lo que hace /unclaim

    const res = await undo(body.undo.redemptionId);

    expect(res.status).toBe(404);
  });

  it('otro niño no puede deshacer el canje ajeno (404, sin filtrar existencia)', async () => {
    const { body } = await redeem();

    const res = await undo(body.undo.redemptionId, appFor(OTHER_CHILD_ID, 'org-2'));

    expect(res.status).toBe(404);
    expect(balanceOf(CHILD_ID)).toBe(90);
    expect(rows.filter(r => r.action === 'redeem')).toHaveLength(1);
  });

  it('otra organización con el mismo childId tampoco puede', async () => {
    const { body } = await redeem();

    const res = await undo(body.undo.redemptionId, appFor(CHILD_ID, 'org-2'));

    expect(res.status).toBe(404);
    expect(balanceOf(CHILD_ID)).toBe(90);
  });

  it('rechaza ids que no son numéricos', async () => {
    const res = await request(app).post('/api/rewards/redemptions/abc/undo').send({});

    expect(res.status).toBe(400);
  });

  it('premio con Home Assistant: 409 REDEMPTION_NOT_UNDOABLE y conserva el cobro', async () => {
    const { body } = await redeem();
    rows.find(r => r.action === 'redeem')!.id = 555;
    reward.ha_action = JSON.stringify({ type: 'service', service: 'light.turn_on' });

    const res = await undo(555);

    expect(res.status).toBe(409);
    expect(res.body.code).toBe('REDEMPTION_NOT_UNDOABLE');
    expect(balanceOf(CHILD_ID)).toBe(90);
    expect(body.undo.redemptionId).not.toBe(555);
  });

  describe('efectos de /redeem que se restauran', () => {
    it('cooldown: tras deshacer se puede volver a comprar de inmediato', async () => {
      const first = await redeem();
      const blocked = await redeem();
      expect(blocked.status).toBe(429);
      expect(blocked.body.code).toBe('COOLDOWN_ACTIVE');

      await undo(first.body.undo.redemptionId);
      const again = await redeem();

      expect(again.status).toBe(200);
    });

    it('sin deshacer, el cooldown sigue vigente (deshacer no lo esquiva)', async () => {
      await redeem();
      advance(WINDOW_MS - 1);

      const again = await redeem();

      expect(again.status).toBe(429);
    });

    it('límite diario: el canje deshecho no consume el cupo', async () => {
      limits.daily = 1;
      const first = await redeem();
      expect((await redeem()).status).toBe(429);

      await undo(first.body.undo.redemptionId);
      const again = await redeem();

      expect(again.status).toBe(200);
      expect(rows.filter(r => r.action === 'redeem')).toHaveLength(1);
    });

    it('precio dinámico: revierte el spike si nadie volvió a canjear', async () => {
      spikeOnRedeem = true;
      const { body } = await redeem();
      expect(reward.cost).toBe(15);

      const res = await undo(body.undo.redemptionId);

      expect(res.body.priceReverted).toBe(true);
      expect(reward.cost).toBe(10);
      expect(priceHistory).toBeNull();
    });

    it('precio dinámico: sin spike no toca el precio', async () => {
      const { body } = await redeem();

      const res = await undo(body.undo.redemptionId);

      expect(res.body.priceReverted).toBe(false);
      expect(reward.cost).toBe(10);
    });
  });
});

describe('integridad del saldo: lock por niño', () => {
  const unclaim = (id: number) => request(app).post(`/api/rewards/redemptions/${id}/unclaim`).send({});

  it('doble toque simultáneo de canje: un solo débito y un 429', async () => {
    const results = await Promise.all([redeem(), redeem()]);

    expect(results.map(r => r.status).sort()).toEqual([200, 429]);
    expect(rows.filter(r => r.action === 'redeem')).toHaveLength(1);
    expect(balanceOf(CHILD_ID)).toBe(90);
  });

  it('límite diario con ráfaga: solo un canje pasa aunque lleguen juntos', async () => {
    limits.daily = 1;

    const results = await Promise.all([redeem(), redeem(), redeem()]);

    expect(results.filter(r => r.status === 200)).toHaveLength(1);
    expect(rows.filter(r => r.action === 'redeem')).toHaveLength(1);
  });

  it('el débito queda escrito ANTES de ejecutar Home Assistant', async () => {
    const { HomeAssistantService } = await import('../src/services/homeassistant.service.js');
    reward.ha_action = JSON.stringify({ type: 'service', service: 'light.turn_on' });
    let debitsWhenHaFired = -1;
    vi.mocked(HomeAssistantService.executeAction).mockImplementationOnce(async () => {
      debitsWhenHaFired = rows.filter(r => r.action === 'redeem').length;
      return true;
    });

    const res = await redeem();

    expect(res.status).toBe(200);
    expect(debitsWhenHaFired).toBe(1);
  });

  it('si Home Assistant falla el canje queda cobrado y se pide activación manual (nunca gratis)', async () => {
    const { HomeAssistantService } = await import('../src/services/homeassistant.service.js');
    reward.ha_action = JSON.stringify({ type: 'service', service: 'light.turn_on' });
    vi.mocked(HomeAssistantService.executeAction).mockResolvedValueOnce(false);

    const res = await redeem();

    expect(res.status).toBe(200);
    expect(res.body.homeAssistant).toEqual({ executed: false, requiresManualActivation: true });
    expect(balanceOf(CHILD_ID)).toBe(90);
  });

  it('un fallo al escribir el débito revierte y NO deja el cooldown puesto', async () => {
    const original = connectionExecuteSpy.impl;
    connectionExecuteSpy.impl = async (sql: string, params?: unknown[]) => {
      if (/INSERT INTO activity_log[^]*'redeem'/i.test(sql)) throw new Error('DB caída');
      return original(sql, params);
    };
    try {
      expect((await redeem()).status).toBe(500);
    } finally {
      connectionExecuteSpy.impl = original;
    }

    const retry = await redeem(); // sin esperar 5 min: el cooldown no debe haber quedado marcado

    expect(retry.status).toBe(200);
    expect(rows.filter(r => r.action === 'redeem')).toHaveLength(1);
  });

  it('unclaim de un padre: devuelve monedas, deja auditoría, libera el cooldown y el segundo es 404', async () => {
    const { body } = await redeem();
    const id = body.undo.redemptionId;

    const first = await unclaim(id);
    expect(first.status).toBe(200);
    expect(first.body.coinsRefunded).toBe(10);
    expect(balanceOf(CHILD_ID)).toBe(100);
    expect(rows.filter(r => r.action === 'undo_redeem')).toHaveLength(1);

    const second = await unclaim(id);
    expect(second.status).toBe(404);
    expect(second.body.code).toBe('REDEMPTION_NOT_FOUND');

    // El cooldown de 5 min ya no bloquea volver a canjear.
    expect((await redeem()).status).toBe(200);
  });

  it('unclaim simultáneo: uno gana (200) y el otro recibe 404, no 500', async () => {
    const { body } = await redeem();

    const [a, b] = await Promise.all([unclaim(body.undo.redemptionId), unclaim(body.undo.redemptionId)]);

    expect([a.status, b.status].sort()).toEqual([200, 404]);
    expect(balanceOf(CHILD_ID)).toBe(100);
  });
});
