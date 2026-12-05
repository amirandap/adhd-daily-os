/**
 * Daily Price Adjustment Cron Job
 *
 * Recorre todas las tareas activas, calcula señales de los últimos
 * N días desde `activity_log` y aplica el algoritmo de
 * `services/dynamicPricing.ts`. Cada cambio se persiste en
 * `tasks.coins` y queda auditado en `task_price_history`.
 *
 * El horario es por niño y se lee desde `dynamic_pricing_config`.
 * Por defecto: medianoche en zona `America/Santo_Domingo`.
 *
 * Ver: docs/DYNAMIC_PRICING.md
 */

import cron, { type ScheduledTask } from 'node-cron';
import { pool } from '../services/mysql.js';
import { invalidateTableCache } from '../utils/cache.js';
import { scheduledDaysInWindow } from '../utils/schedule.js';
import {
  calculateNewPrice,
  priceTrendOf,
  DEFAULT_CONFIG,
  type PricingConfig,
  type PricingResult,
} from '../services/dynamicPricing.js';

import { logger } from '../utils/logger.js';
import { TZ } from '../utils/tz.js';
// ─────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────

interface ChildConfigRow {
  child_id: number;
  enabled: number;
  /**
   * Ajuste automático del precio de TAREAS. OFF por defecto desde
   * `008_consistency_model.sql` — ver el comentario en `runDailyAdjustmentForChild`.
   * Puede venir `undefined` si la migración todavía no corrió: se trata como OFF.
   */
  tasks_enabled?: number;
  rewards_enabled: number;
  lookback_days: number;
  weight_completion: number | string;
  weight_difficulty: number | string;
  weight_redemption: number | string;
  completion_threshold_low: number | string;
  completion_threshold_high: number | string;
  reward_threshold_low: number | string;
  reward_threshold_high: number | string;
  min_multiplier: number | string;
  max_multiplier: number | string;
  max_daily_change: number | string;
  cooldown_days: number;
  cooldown_strength: number | string;
  idle_boost_after_days: number;
  idle_boost_strength: number | string;
  cron_expression: string;
  cron_timezone: string;
}

interface TaskRow {
  id: string;
  child_id: number;
  coins: number;
  base_coins: number | null;
  last_price_change: Date | string | null;
  days_of_week: string | null;
}

interface RewardRow {
  id: string;
  child_id: number;
  cost: number;
  base_cost: number | null;
  last_price_change: Date | string | null;
}

interface SignalRow {
  total: number;
  completed: number;
  avg_diff: number | null;
  days_since_last_completion: number | null;
}

// ─────────────────────────────────────────────────────────────
// DB helpers
// ─────────────────────────────────────────────────────────────

const num = (v: number | string): number =>
  typeof v === 'number' ? v : parseFloat(v);

function daysSince(ts: Date | string | null | undefined): number | null {
  if (!ts) return null;
  const t = typeof ts === 'string' ? new Date(ts).getTime() : ts.getTime();
  if (Number.isNaN(t)) return null;
  return Math.max(0, (Date.now() - t) / 86_400_000);
}

function configFromRow(row: ChildConfigRow): PricingConfig {
  return {
    lookbackDays: row.lookback_days,
    weightCompletion: num(row.weight_completion),
    weightDifficulty: num(row.weight_difficulty),
    weightRedemption: num(row.weight_redemption),
    completionThresholdLow: num(row.completion_threshold_low),
    completionThresholdHigh: num(row.completion_threshold_high),
    rewardThresholdLow: num(row.reward_threshold_low),
    rewardThresholdHigh: num(row.reward_threshold_high),
    minMultiplier: num(row.min_multiplier),
    maxMultiplier: num(row.max_multiplier),
    maxDailyChange: num(row.max_daily_change),
    cooldownDays: row.cooldown_days,
    cooldownStrength: num(row.cooldown_strength),
    idleBoostAfterDays: row.idle_boost_after_days,
    idleBoostStrength: num(row.idle_boost_strength),
  };
}

async function loadConfigs(): Promise<ChildConfigRow[]> {
  const [rows] = await pool.execute(
    `SELECT * FROM dynamic_pricing_config WHERE enabled = 1`
  );
  return rows as ChildConfigRow[];
}

async function loadTasksForChild(childId: number): Promise<TaskRow[]> {
  const [rows] = await pool.execute(
    `SELECT id, child_id, coins, base_coins, last_price_change, days_of_week FROM tasks WHERE child_id = ?`,
    [childId]
  );
  return rows as TaskRow[];
}

/**
 * Días programados de la tarea dentro de la ventana de lookback, usado como
 * DENOMINADOR de la tasa de completación — de ahí el piso de 1, que evita
 * dividir por cero. La utilidad compartida devuelve el conteo real
 * (`utils/schedule.ts`); el piso es una decisión de este caller.
 */
function scheduledDaysInLookback(daysOfWeek: string | null, lookbackDays: number): number {
  return Math.max(1, scheduledDaysInWindow(daysOfWeek, lookbackDays));
}

async function loadRewardsForChild(childId: number): Promise<RewardRow[]> {
  const [rows] = await pool.execute(
    `SELECT id, child_id, cost, base_cost, last_price_change FROM rewards WHERE child_id = ?`,
    [childId]
  );
  return rows as RewardRow[];
}

/**
 * Calcula señales para una tarea desde activity_log.
 *  - completed                  = días distintos con al menos un complete
 *  - avg_diff                   = promedio numérico del difficulty_feedback
 *  - days_since_last_completion = (now - max(timestamp)) en días, null si nunca
 *
 * @param scheduledDays  Denominador para la tasa de completación.
 *   Para tareas con daysOfWeek, usa el número de días programados
 *   en la ventana de lookback. Esto evita penalizar tareas como Fútbol
 *   (solo Mar/Jue) por los días en que nunca estuvieron programadas.
 */
async function loadSignals(
  taskId: string,
  childId: number,
  lookbackDays: number,
  scheduledDays: number = lookbackDays
): Promise<SignalRow> {
  const [rows] = await pool.execute(
    `
    SELECT
      COUNT(DISTINCT DATE(timestamp)) AS completed,
      AVG(
        CASE difficulty_feedback
          WHEN 'angry'   THEN -1
          WHEN 'neutral' THEN  0
          WHEN 'happy'   THEN  1
          ELSE NULL
        END
      ) AS avg_diff
    FROM activity_log
    WHERE task_id = ?
      AND child_id = ?
      AND type = 'task'
      AND action = 'complete'
      AND timestamp >= (CURRENT_DATE - INTERVAL ? DAY)
    `,
    [taskId, childId, lookbackDays]
  );
  const r = (rows as any[])[0];

  // Días desde la última completación (sin restricción de ventana, para idle boost)
  const [lastRows] = await pool.execute(
    `SELECT MAX(timestamp) AS last_ts
     FROM activity_log
     WHERE task_id = ? AND child_id = ? AND type = 'task' AND action = 'complete'`,
    [taskId, childId]
  );
  const lastTs = (lastRows as any[])[0]?.last_ts ?? null;

  return {
    total: scheduledDays, // usa días programados como denominador, no días totales
    completed: Number(r?.completed ?? 0),
    avg_diff: r?.avg_diff === null || r?.avg_diff === undefined ? null : Number(r.avg_diff),
    days_since_last_completion: daysSince(lastTs),
  };
}

async function persistAdjustment(
  task: TaskRow,
  result: PricingResult,
  signal: SignalRow
): Promise<void> {
  const trend = priceTrendOf(result.oldCoins, result.newCoins);

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    // 1. Actualizar tasks (siempre stamp last_price_change y trend, aun
    //    si no cambió, para indicar que el algoritmo corrió)
    await conn.execute(
      `UPDATE tasks
       SET coins = ?, price_trend = ?, last_price_change = NOW()
       WHERE id = ?`,
      [result.newCoins, trend, task.id]
    );

    // 2. Insertar en histórico SOLO si el precio cambió. Que el algoritmo
    //    corrió ya queda auditado en tasks.last_price_change (stamp de arriba);
    //    insertar 'no_change' cada noche por tarea hacía crecer esta tabla
    //    ~32 filas/día sin aportar información.
    if (result.changed) {
      await conn.execute(
        `INSERT INTO task_price_history
          (task_id, child_id, old_coins, new_coins, reason,
           completion_rate_7d, avg_difficulty, delta)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          task.id,
          task.child_id,
          result.oldCoins,
          result.newCoins,
          result.reason,
          signal.total > 0 ? signal.completed / signal.total : 0,
          signal.avg_diff,
          result.delta,
        ]
      );
    }

    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

/**
 * Retención de `task_price_history`. El único consumidor real es
 * PriceHistoryModal, que pide las últimas 50 filas globales; el tope duro de
 * los endpoints es 500 (global) / 200 (por tarea). 90 días es holgadamente
 * más de lo que cualquiera de esas vistas alcanza a mostrar.
 */
const TASK_PRICE_HISTORY_RETENTION_DAYS = 90;

async function pruneTaskPriceHistory(childId: number): Promise<number> {
  const [result] = await pool.execute(
    `DELETE FROM task_price_history
     WHERE child_id = ? AND applied_at < (NOW() - INTERVAL ? DAY)`,
    [childId, TASK_PRICE_HISTORY_RETENTION_DAYS]
  );
  return Number((result as any)?.affectedRows ?? 0);
}

const REWARD_PRICE_HISTORY_RETENTION_DAYS = 90;

async function pruneRewardPriceHistory(childId: number): Promise<number> {
  const [result] = await pool.execute(
    // `created_at`, NO `applied_at`: así está creada la tabla en producción
    // (task_price_history sí usa applied_at — no son simétricas). Con
    // applied_at esto tiraba ER_BAD_FIELD_ERROR y abortaba el job nocturno
    // entero para ese niño, antes de llegar al ajuste de precios.
    `DELETE FROM reward_price_history
     WHERE child_id = ? AND created_at < (NOW() - INTERVAL ? DAY)`,
    [childId, REWARD_PRICE_HISTORY_RETENTION_DAYS]
  );
  return Number((result as any)?.affectedRows ?? 0);
}

// ─────────────────────────────────────────────────────────────
// Núcleo: ejecutar el ajuste para un niño
// ─────────────────────────────────────────────────────────────

/** Niños con un ajuste en curso: evita corridas solapadas (cron duplicado + "ejecutar ahora"). */
const runningChildren = new Set<number>();

export async function runDailyAdjustmentForChild(
  configRow: ChildConfigRow
): Promise<{ processed: number; changed: number }> {
  if (runningChildren.has(configRow.child_id)) {
    logger.warn(`[DynamicPricing] child ${configRow.child_id}: ya hay un ajuste en curso, se omite`);
    return { processed: 0, changed: 0 };
  }
  runningChildren.add(configRow.child_id);
  try {
    return await runDailyAdjustmentForChildUnguarded(configRow);
  } finally {
    runningChildren.delete(configRow.child_id);
  }
}

async function runDailyAdjustmentForChildUnguarded(
  configRow: ChildConfigRow
): Promise<{ processed: number; changed: number }> {
  const config = configFromRow(configRow);

  // ── Tareas ───────────────────────────────────────────────
  // OFF por defecto desde `008_consistency_model.sql`.
  //
  // Este algoritmo trata la tarea como un bien escaso: sube el precio cuando
  // la tasa de completación cae (< completionThresholdLow) y lo baja cuando
  // sube (> completionThresholdHigh), más un idle boost que crece con los
  // días sin completarla. Sobre una rutina infantil eso enseña la
  // contingencia inversa a la buscada: evitar la tarea paga más que hacerla.
  //
  // Lo reemplaza el bonus por constancia (`services/consistency.ts`), que se
  // paga en el acto al completar y solo puede subir con más días hechos.
  // El flag queda para poder reactivarlo en tareas puntuales (no rutinas),
  // donde el precio por demanda sí es honesto.
  let changed = 0;
  let tasksProcessed = 0;

  if (configRow.tasks_enabled) {
    const tasks = await loadTasksForChild(configRow.child_id);
    tasksProcessed = tasks.length;

    for (const task of tasks) {
      try {
        // Inicializar base_coins si todavía es NULL
        const base = task.base_coins ?? task.coins;
        if (task.base_coins === null) {
          await pool.execute(
            `UPDATE tasks SET base_coins = ? WHERE id = ?`,
            [base, task.id]
          );
        }

        // Ajustar el denominador para tareas con días restringidos (daysOfWeek)
        const scheduledDays = scheduledDaysInLookback(task.days_of_week, config.lookbackDays);
        const signal = await loadSignals(task.id, task.child_id, config.lookbackDays, scheduledDays);
        const completionRate = signal.total > 0 ? signal.completed / signal.total : 0;

        const result = calculateNewPrice(
          {
            taskId: task.id,
            baseCoins: base,
            currentCoins: task.coins,
            completionRate7d: completionRate,
            avgDifficulty: signal.avg_diff,
            daysSinceLastCompletion: signal.days_since_last_completion,
            daysSinceLastPriceChange: daysSince(task.last_price_change),
          },
          config
        );

        await persistAdjustment(task, result, signal);
        if (result.changed) changed++;
      } catch (err) {
        logger.error(
          `[DynamicPricing] Error en task ${task.id} (child ${configRow.child_id}):`,
          err
        );
      }
    }

    invalidateTableCache('tasks');
  }

  // ── Rewards ──────────────────────────────────────────────
  // También OFF por defecto desde `008_consistency_model.sql`: sin el spike
  // ×1.5 del canje (routes/rewards.ts) este ÷1.5 no tiene nada que revertir.
  // El control de saciación pasó a los límites explícitos de canje
  // (daily/weekly/global), que no vuelven el precio impredecible.
  let rewardsChanged = 0;
  let rewardsProcessed = 0;
  if (configRow.rewards_enabled) {
    const rewards = await loadRewardsForChild(configRow.child_id);
    rewardsProcessed = rewards.length;

    for (const reward of rewards) {
      try {
        const baseCost = Number(reward.base_cost ?? reward.cost ?? 0);

        // Skip free rewards — no meaningful pricing on 0-cost items
        if (baseCost <= 0) continue;

        if (reward.base_cost === null) {
          await pool.execute(
            `UPDATE rewards SET base_cost = ? WHERE id = ?`,
            [baseCost, reward.id]
          );
        }

        // Guard against null/corrupted cost (treat 0 when baseCost>0 as uninitialized → restore to baseCost)
        const currentCostRaw = Number(reward.cost ?? 0);
        if (currentCostRaw <= 0) {
          // First-time initialization: set cost = baseCost, don't run pricing yet
          await pool.execute(
            `UPDATE rewards SET cost = ?, base_cost = ?, last_price_change = NOW() WHERE id = ?`,
            [baseCost, baseCost, reward.id]
          );
          rewardsChanged++;
          continue;
        }
        const currentCost = currentCostRaw;

        // ── New reward pricing model: ÷1.5 nightly cooldown ─────────────
        // The ×1.5 spike happens instantly at redemption time (rewards.ts).
        // Here we only run the COOLDOWN: if the reward was NOT redeemed in
        // the last 24 h, divide its price by 1.5 (floor = base_cost).
        // This makes the cooldown the exact inverse of the spike.

        // Check for a redemption in the last 24 hours
        const [recentRows] = await pool.execute(
          `SELECT COUNT(*) AS cnt
           FROM activity_log
           WHERE reward_id = ? AND child_id = ?
             AND type = 'reward' AND action = 'redeem'
             AND timestamp >= NOW() - INTERVAL 24 HOUR`,
          [reward.id, reward.child_id]
        );
        const redeemedToday = Number((recentRows as any[])[0]?.cnt ?? 0) > 0;

        if (redeemedToday) {
          // Price was already bumped at redemption time; skip cooldown
          continue;
        }

        if (currentCost <= baseCost) {
          // Already at floor; nothing to do
          continue;
        }

        // Idempotencia: el ÷1.5 no se reaplica si el precio ya cambió en las
        // últimas 20 h (corrida duplicada, "ejecutar ahora" tras el cron nocturno).
        const [freshRows] = await pool.execute(
          `SELECT COUNT(*) AS cnt FROM rewards
           WHERE id = ? AND last_price_change >= NOW() - INTERVAL 20 HOUR`,
          [reward.id]
        );
        if (Number((freshRows as any[])[0]?.cnt ?? 0) > 0) continue;

        // Apply ÷1.5 cooldown (same ratio as the spike, reversed)
        const COOLDOWN_DIVISOR = 1.5;
        const newCost = Math.max(baseCost, Math.round(currentCost / COOLDOWN_DIVISOR));

        if (newCost === currentCost) continue; // rounding absorbed the change

        const trend = priceTrendOf(currentCost, newCost);
        const conn  = await pool.getConnection();
        try {
          await conn.beginTransaction();
          await conn.execute(
            `UPDATE rewards SET cost = ?, price_trend = ?, last_price_change = NOW() WHERE id = ?`,
            [newCost, trend, reward.id]
          );
          await conn.execute(
            `INSERT INTO reward_price_history
               (reward_id, child_id, old_cost, new_cost, reason, delta)
             VALUES (?, ?, ?, ?, 'cooldown_to_base', ?)`,
            [reward.id, reward.child_id, currentCost, newCost,
             ((newCost - currentCost) / currentCost).toFixed(4)]
          );
          await conn.commit();
        } catch (err) {
          await conn.rollback();
          throw err;
        } finally {
          conn.release();
        }
        rewardsChanged++;
        // ─────────────────────────────────────────────────────────────────
      } catch (err) {
        logger.error(
          `[DynamicPricing] Error en reward ${reward.id} (child ${configRow.child_id}):`,
          err
        );
      }
    }

    invalidateTableCache('rewards');
  }

  try {
    const pruned = await pruneTaskPriceHistory(configRow.child_id);
    if (pruned > 0) {
      logger.info(
        `[DynamicPricing] child ${configRow.child_id}: purgadas ${pruned} filas de task_price_history ` +
        `con más de ${TASK_PRICE_HISTORY_RETENTION_DAYS} días`
      );
    }
  } catch (err) {
    logger.error(
      `[DynamicPricing] child ${configRow.child_id}: fallo purgando task_price_history:`,
      err
    );
  }

  try {
    const pruned = await pruneRewardPriceHistory(configRow.child_id);
    if (pruned > 0) {
      logger.info(
        `[DynamicPricing] child ${configRow.child_id}: purgadas ${pruned} filas de reward_price_history ` +
        `con más de ${REWARD_PRICE_HISTORY_RETENTION_DAYS} días`
      );
    }
  } catch (err) {
    logger.error(
      `[DynamicPricing] child ${configRow.child_id}: fallo purgando reward_price_history:`,
      err
    );
  }

  return {
    processed: tasksProcessed + rewardsProcessed,
    changed: changed + rewardsChanged,
  };
}

/** Ejecución manual acotada a un solo niño (scope del request). */
export async function runDailyAdjustmentForOneChild(childId: number): Promise<void> {
  const configs = await loadConfigs();
  const cfg = configs.find(c => Number(c.child_id) === Number(childId));
  if (!cfg) return;
  const { processed, changed } = await runDailyAdjustmentForChild(cfg);
  logger.info(`[DynamicPricing] child ${cfg.child_id}: ${changed}/${processed} elementos ajustados (manual)`);
}

/** Punto de entrada manual (botón "ejecutar ahora" en el dashboard parental). */
export async function runDailyAdjustmentForAllChildren(): Promise<void> {
  const configs = await loadConfigs();
  for (const cfg of configs) {
    try {
      const { processed, changed } = await runDailyAdjustmentForChild(cfg);
      logger.info(
        `[DynamicPricing] child ${cfg.child_id}: ${changed}/${processed} elementos ajustados (tareas + rewards)`
      );
    } catch (err) {
      logger.error(`[DynamicPricing] child ${cfg.child_id} fallo:`, err);
    }
  }
}

// ─────────────────────────────────────────────────────────────
// Scheduler
// ─────────────────────────────────────────────────────────────

const scheduledTasks = new Map<number, ScheduledTask>();

/**
 * Registra un cron por niño usando su `cron_expression` y zona horaria.
 *
 * Si la configuración cambia (por ej. el padre edita la hora desde el
 * dashboard), `reloadDynamicPricingScheduler()` puede invocarse para
 * re-registrar los jobs.
 */
async function startDynamicPricingSchedulerInner(): Promise<void> {
  let configs: ChildConfigRow[];
  try {
    configs = await loadConfigs();
  } catch (err) {
    logger.error('[DynamicPricing] No pude cargar configs (¿migración pendiente?):', err);
    return;
  }

  // Si no hay configs (BD recién creada sin niños) registramos un job
  // global con defaults para que el sistema haga algo razonable.
  if (configs.length === 0) {
    const job = cron.schedule(
      '0 0 * * *',
      () => {
        runDailyAdjustmentForAllChildren().catch(err =>
          logger.error('[DynamicPricing] Default job error:', err)
        );
      },
      { timezone: TZ }
    );
    scheduledTasks.get(-1)?.stop();
    scheduledTasks.set(-1, job);
    logger.info(
      `[DynamicPricing] Cron registrado (default 0 0 * * * America/Santo_Domingo). ` +
      `Pesos: w1=${DEFAULT_CONFIG.weightCompletion} w2=${DEFAULT_CONFIG.weightDifficulty}`
    );
    return;
  }

  for (const cfg of configs) {
    if (!cron.validate(cfg.cron_expression)) {
      logger.error(
        `[DynamicPricing] Cron inválido para child ${cfg.child_id}: "${cfg.cron_expression}". Saltando.`
      );
      continue;
    }

    const job = cron.schedule(
      cfg.cron_expression,
      () => {
        runDailyAdjustmentForChild(cfg)
          .then(({ processed, changed }) => {
            logger.info(
              `[DynamicPricing] child ${cfg.child_id}: ${changed}/${processed} elementos ajustados (tareas + rewards)`
            );
          })
          .catch(err =>
            logger.error(`[DynamicPricing] child ${cfg.child_id} job error:`, err)
          );
      },
      { timezone: cfg.cron_timezone || TZ }
    );

    scheduledTasks.get(cfg.child_id)?.stop();
    scheduledTasks.set(cfg.child_id, job);
    logger.info(
      `[DynamicPricing] child ${cfg.child_id}: cron "${cfg.cron_expression}" (${cfg.cron_timezone})`
    );
  }
}

/** Cadena de promesas: serializa arranques/recargas para que nunca se solapen. */
let schedulerChain: Promise<void> = Promise.resolve();

function stopAllJobs(): void {
  for (const job of scheduledTasks.values()) job.stop();
  scheduledTasks.clear();
}

export function startDynamicPricingScheduler(): Promise<void> {
  const next = schedulerChain.then(async () => {
    stopAllJobs();
    await startDynamicPricingSchedulerInner();
  });
  schedulerChain = next.catch(() => undefined);
  return next;
}

/** Detiene los jobs y los vuelve a registrar leyendo la configuración fresca. */
export function reloadDynamicPricingScheduler(): Promise<void> {
  return startDynamicPricingScheduler();
}
