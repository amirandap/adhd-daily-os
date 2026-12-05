/**
 * Tests del spike de precio ×1.5 al canjear, con cap en ×3 del base_cost
 * (`src/routes/rewards.ts`, ruta `POST /:id/redeem`).
 *
 * Es el freno anti-binge: cada canje encarece el premio en el acto, para
 * que el siguiente canje de la misma sesión ya cueste más. Sin el cap, el
 * precio crecería exponencialmente hasta volver el premio inalcanzable.
 *
 * NOTA — la lógica está INLINE en el handler (no hay una función pura que
 * testear), así que estos tests montan el router real con supertest y todo
 * el I/O mockeado. Nada toca la base. Extraer el cálculo a
 * `services/dynamicPricing.ts` lo haría testeable sin montar Express, pero
 * eso es un refactor del código fuente y queda anotado como pendiente.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import express from 'express';
import request from 'supertest';
import { getRewardPrerequisiteStatus } from '../src/services/rewardPrerequisites.js';

// ── Estado simulado ───────────────────────────────────────────────────────

interface RewardState {
  id: string;
  name: string;
  cost: number;
  base_cost: number;
  ha_action: string | null;
}

let reward: RewardState;
let balance: number;

/**
 * Espeja `dynamic_pricing_config.rewards_enabled` para este niño.
 * OFF por defecto desde `008_consistency_model.sql` — ver el describe
 * "spike APAGADO por defecto" más abajo.
 */
let rewardsPricingEnabled: 0 | 1;

const priceUpdates: Array<{ cost: number; rewardId: string; childId: number }> = [];
const activityRows: Array<Record<string, unknown>> = [];

// ── Mocks ─────────────────────────────────────────────────────────────────

const baseExecute = async (sql: string, params: unknown[] = []) => {
  if (/SELECT daily_redeem_limit/i.test(sql)) {
    return [[{ daily_redeem_limit: null, weekly_redeem_limit: null, global_redeem_limit: null }], []];
  }
  if (/COUNT\(\*\) AS cnt/i.test(sql)) {
    return [[{ cnt: 0 }], []];
  }
  if (/pricing_enabled/i.test(sql)) {
    // El handler lee precio y flag en UNA query con LEFT JOIN a
    // dynamic_pricing_config. Sin fila de config, el COALESCE da 0 → sin spike.
    return [[{
      cost: reward.cost,
      base_cost: reward.base_cost,
      pricing_enabled: rewardsPricingEnabled,
    }], []];
  }
  if (/UPDATE rewards\s+SET cost = LEAST\(ROUND\(cost \* 1\.5\), ROUND\(base_cost \* 3\)\)/i.test(sql)) {
    // El UPDATE atómico calcula el tope en SQL: se emula igual aquí.
    reward.cost = Math.min(Math.round(reward.cost * 1.5), Math.round(reward.base_cost * 3));
    priceUpdates.push({
      cost: reward.cost,
      rewardId: params[0] as string,
      childId: params[1] as number,
    });
    return [{ affectedRows: 1 }, []];
  }
  if (/SUM\(coins_change\), 0\) AS balance/i.test(sql)) {
    return [[{ balance }], []];
  }
  if (/^\s*INSERT INTO activity_log/i.test(sql)) {
    // [childId, rewardId, rewardName, coinsChange, ts, ts]
    activityRows.push({ coins_change: params[3], reward_id: params[1] });
    balance += Number(params[3]);
    return [{ affectedRows: 1, insertId: 55 }, []];
  }
  if (/INSERT INTO reward_price_history/i.test(sql)) {
    return [{ affectedRows: 1 }, []];
  }
  return [[], []];
};
const execute = vi.fn(baseExecute);

vi.mock('../src/services/database.js', () => ({
  TABLES: { REWARDS: 'rewards', ACTIVITY_LOG: 'activity_log', CHILD_STATS: 'child_stats' },
  getAllRecords: vi.fn(async () => [{ fields: { tasks_completed: 0, current_streak: 0 } }]),
  findRecordsByField: vi.fn(async () => [
    { id: 'rec', fields: { id: reward.id, name: reward.name, cost: reward.cost, ha_action: reward.ha_action } },
  ]),
  createRecord: vi.fn(),
  updateRecord: vi.fn(),
  deleteRecord: vi.fn(),
  sumField: vi.fn(async () => balance),
  pool: {
    execute: (...args: [string, unknown[]?]) => execute(...args),
    getConnection: async () => ({
      execute: (...args: [string, unknown[]?]) => execute(...args),
      beginTransaction: async () => undefined,
      commit: async () => undefined,
      rollback: async () => undefined,
      release: () => undefined,
    }),
  },
}));

vi.mock('../src/services/homeassistant.service.js', () => ({
  HomeAssistantService: { executeAction: vi.fn(async () => false) },
}));

vi.mock('../src/middleware/rateLimiters.js', () => ({
  strictLimiter: (_req: unknown, _res: unknown, next: () => void) => next(),
  standardLimiter: (_req: unknown, _res: unknown, next: () => void) => next(),
  authLimiter: (_req: unknown, _res: unknown, next: () => void) => next(),
}));

// Spike tests focus on pricing, not task prerequisites. The dedicated tests
// cover weekday requirement evaluation separately.
vi.mock('../src/services/rewardPrerequisites.js', () => ({
  getRewardPrerequisiteStatus: vi.fn(async (_childId: number, rewardId: string) => ({
    rewardId, eligible: true, requirements: [], missing: []
  }))
}));

// Scheduled access is tested against the real router in routine.test.ts.
// Pricing fixtures represent a child with no enabled scheduled routine.
vi.mock('../src/services/routine.js', async importOriginal => {
  const actual = await importOriginal<typeof import('../src/services/routine.js')>();
  return { ...actual, assertRoutineRewardAccess: vi.fn(async () => undefined) };
});

const rewardsRouter = (await import('../src/routes/rewards.js')).default;

// ── App de prueba ─────────────────────────────────────────────────────────

const CHILD_ID = 2;

const app = (() => {
  const a = express();
  a.use(express.json());
  a.use((req, _res, next) => {
    req.childId = CHILD_ID;
    next();
  });
  a.use('/api/rewards', rewardsRouter);
  return a;
})();

const redeem = () => request(app).post(`/api/rewards/${reward.id}/redeem`).send({});

/**
 * El handler mantiene un cooldown de 5 min en memoria por (premio, niño), en
 * un Map de módulo que NO está exportado: sobrevive entre tests y no se puede
 * limpiar desde afuera. En vez de resetearlo, el reloj simulado avanza y
 * nunca retrocede — cada test arranca una hora después del anterior, así el
 * cooldown que dejó el test previo ya expiró. Sólo se falsea `Date`; los
 * timers de Express/supertest siguen siendo reales.
 */
let clock = new Date('2026-08-26T12:00:00Z').getTime();

function advanceSixMinutes() {
  clock += 6 * 60 * 1000;
  vi.setSystemTime(clock);
}

beforeEach(() => {
  execute.mockReset();
  execute.mockImplementation(baseExecute);
  reward = { id: 'youtube-tv-30min', name: 'YouTube 30 min', cost: 10, base_cost: 10, ha_action: null };
  balance = 100_000;
  // Los tests del spike lo encienden explícitamente. El describe de
  // "APAGADO por defecto" lo deja en 0 para fijar el default de producción.
  rewardsPricingEnabled = 1;
  priceUpdates.length = 0;
  activityRows.length = 0;
  vi.useFakeTimers({ toFake: ['Date'] });
  clock += 60 * 60 * 1000; // el reloj sólo avanza: mata el cooldown del test anterior
  vi.setSystemTime(clock);
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
});

// ── Tests ─────────────────────────────────────────────────────────────────

describe('spike APAGADO por defecto (rewards_enabled = 0)', () => {
  // Desde `008_consistency_model.sql` el spike ×1.5 está apagado en producción.
  // Encarecer el premio en el acto controlaba la saciación, pero dejaba el
  // precio impredecible el resto del día: la niña no podía anticipar cuánto
  // costaba algo antes de decidir. Ese control pasó a los límites explícitos
  // de canje (daily/weekly/global) y al cooldown de 5 min.
  beforeEach(() => {
    rewardsPricingEnabled = 0;
  });

  it('el canje NO cambia el precio del premio', async () => {
    const res = await redeem();

    expect(res.status).toBe(200);
    expect(reward.cost).toBe(10);
    expect(priceUpdates).toHaveLength(0);
  });

  it('canjes repetidos dejan el precio clavado en su base', async () => {
    for (let i = 0; i < 5; i++) {
      await redeem();
      advanceSixMinutes();
    }

    expect(reward.cost).toBe(10);
    expect(priceUpdates).toHaveLength(0);
  });

  it('igual cobra el precio normal: el premio sigue costando monedas', async () => {
    // Apagar el spike NO es hacer los premios gratis.
    await redeem();

    expect(activityRows[0].coins_change).toBe(-10);
  });

  it('FALLA CERRADO: sin fila de config tampoco aplica el spike', async () => {
    // COALESCE(c.rewards_enabled, 0) → un niño sin config no hereda el
    // comportamiento viejo por accidente.
    execute.mockImplementation(async (sql: string, params: unknown[] = []) => {
      if (/pricing_enabled/i.test(sql)) {
        return [[{ cost: reward.cost, base_cost: reward.base_cost, pricing_enabled: 0 }], []];
      }
      return baseExecute(sql, params);
    });

    const res = await redeem();

    expect(res.status).toBe(200);
    expect(priceUpdates).toHaveLength(0);
  });
});

describe('spike ×1.5 al canjear (sólo si rewards_enabled = 1)', () => {
  it('multiplica el precio por 1.5 en el primer canje: 10 → 15', async () => {
    const res = await redeem();

    expect(res.status).toBe(200);
    expect(reward.cost).toBe(15);
  });

  it('descuenta del saldo el precio VIGENTE, no el nuevo', async () => {
    await redeem();

    // Se cobra 10 (el precio al momento del canje); el 15 es para la próxima.
    expect(activityRows[0].coins_change).toBe(-10);
  });

  it('capea en ×3 del base_cost: tras 3 canjes queda en 30, nunca en 33.75', async () => {
    // 10 → 15 → 23 → 30 (cap). Sin cap sería 10 → 15 → 22.5 → 33.75.
    await redeem();
    expect(reward.cost).toBe(15);

    advanceSixMinutes();
    await redeem();
    expect(reward.cost).toBe(23);

    advanceSixMinutes();
    await redeem();
    expect(reward.cost).toBe(30);
  });

  it('una vez en el cap, más canjes NO suben el precio ni escriben en la DB', async () => {
    reward.cost = 30; // ya en el cap (base 10 × 3)

    await redeem();

    expect(reward.cost).toBe(30);
    expect(priceUpdates).toHaveLength(0);
  });

  it('nunca supera base_cost × 3, por muchos canjes que haya', async () => {
    for (let i = 0; i < 8; i++) {
      await redeem();
      advanceSixMinutes();
      expect(reward.cost).toBeLessThanOrEqual(reward.base_cost * 3);
    }
    expect(reward.cost).toBe(30);
  });

  it('el cap escala con base_cost: base 20 → tope 60', async () => {
    reward = { ...reward, cost: 50, base_cost: 20 };

    await redeem();

    expect(reward.cost).toBe(60); // min(round(50*1.5)=75, 20*3=60)
  });

  it('NO cambia el precio cuando base_cost = 0 (premio gratis)', async () => {
    // Sin base no hay referencia: aplicar el cap daría 0 y rompería el premio.
    reward = { ...reward, cost: 0, base_cost: 0 };

    const res = await redeem();

    expect(res.status).toBe(200);
    expect(priceUpdates).toHaveLength(0);
    expect(reward.cost).toBe(0);
  });

  it('escribe el UPDATE de precio scopeado por reward_id Y child_id', async () => {
    await redeem();

    expect(priceUpdates[0]).toEqual({
      cost: 15,
      rewardId: 'youtube-tv-30min',
      childId: CHILD_ID,
    });
  });

  it('un fallo al actualizar el precio NO revierte el canje ya cobrado', async () => {
    // El spike es non-fatal a propósito: la moneda ya salió del saldo.
    execute.mockImplementation(async (sql: string, params: unknown[] = []) => {
      if (/pricing_enabled/i.test(sql)) throw new Error('DB caída');
      return baseExecute(sql, params);
    });

    const res = await redeem();

    expect(res.status).toBe(200);
    expect(activityRows[0].coins_change).toBe(-10);
  });
});

describe('cooldown anti-binge de 5 minutos', () => {
  it('429 al re-canjear el mismo premio antes de 5 minutos', async () => {
    await redeem();

    const res = await redeem(); // sin avanzar el reloj

    expect(res.status).toBe(429);
    expect(res.body.error).toBe('cooldown_active');
  });

  it('el canje bloqueado por cooldown no cobra monedas ni cambia el precio', async () => {
    await redeem();
    const costTrasPrimero = reward.cost;

    await redeem();

    expect(activityRows).toHaveLength(1);
    expect(reward.cost).toBe(costTrasPrimero);
  });

  it('deja canjear de nuevo pasados los 5 minutos', async () => {
    await redeem();
    advanceSixMinutes();

    const res = await redeem();

    expect(res.status).toBe(200);
  });
});

describe('saldo insuficiente', () => {
  it('400 y sin cambio de precio si no alcanzan las monedas', async () => {
    balance = 3; // el premio cuesta 10

    const res = await redeem();

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('NOT_ENOUGH_COINS');
    expect(res.body.details).toEqual({ required: 10, available: 3 });
    expect(priceUpdates).toHaveLength(0);
    expect(activityRows).toHaveLength(0);
  });

  it('el `error` en minúscula sigue presente para el cliente viejo (deprecado)', async () => {
    balance = 3;

    const res = await redeem();

    expect(res.body.error).toBe('not_enough_coins');
    // Los contadores también van planos: `ApiError` del frontend arma
    // `details` con el resto del objeto, no con el `details` anidado.
    expect(res.body.required).toBe(10);
    expect(res.body.available).toBe(3);
  });
});

describe('códigos de error del catálogo', () => {
  it('el cooldown responde COOLDOWN_ACTIVE con los minutos en details', async () => {
    await redeem();

    const res = await redeem(); // sin avanzar el reloj

    expect(res.status).toBe(429);
    expect(res.body.code).toBe('COOLDOWN_ACTIVE');
    expect(res.body.details).toEqual({ cooldownMinutes: 5 });
    // `cooldown_active` es el string que ya consume usePurchaseFlow.
    expect(res.body.error).toBe('cooldown_active');
  });

  it('el mensaje es texto en español para Chichi, no el código', async () => {
    balance = 3;

    const res = await redeem();

    expect(res.body.message).toBe('Te faltan 7 monedas para este premio.');
  });
});

describe('reward prerequisite enforcement', () => {
  it('rejects a purchase with enough coins if a required task is missing', async () => {
    vi.mocked(getRewardPrerequisiteStatus).mockResolvedValueOnce({
      rewardId: 'youtube-tv-30min',
      eligible: false,
      requirements: [{
        taskId: 'quitarse-uniforme', taskName: 'Quitarse el uniforme',
        daysOfWeek: '1,2,3,4,5', appliesToday: true, completedToday: false
      }],
      missing: [{
        taskId: 'quitarse-uniforme', taskName: 'Quitarse el uniforme',
        daysOfWeek: '1,2,3,4,5', appliesToday: true, completedToday: false
      }]
    });

    const res = await redeem();
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('REWARD_PREREQUISITES_NOT_MET');
    expect(res.body.details.missing[0].taskId).toBe('quitarse-uniforme');
    expect(activityRows).toHaveLength(0);
    expect(balance).toBe(100_000);
  });
});
