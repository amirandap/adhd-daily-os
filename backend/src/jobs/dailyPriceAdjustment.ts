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
import {
  calculateNewPrice,
  priceTrendOf,
  DEFAULT_CONFIG,
  type PricingConfig,
  type PricingResult,
} from '../services/dynamicPricing.js';

// ─────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────

interface ChildConfigRow {
  child_id: number;
  enabled: number;
  lookback_days: number;
  weight_completion: number | string;
  weight_difficulty: number | string;
  completion_threshold_low: number | string;
  completion_threshold_high: number | string;
  min_multiplier: number | string;
  max_multiplier: number | string;
  max_daily_change: number | string;
  cron_expression: string;
  cron_timezone: string;
}

interface TaskRow {
  id: string;
  child_id: number;
  coins: number;
  base_coins: number | null;
}

interface SignalRow {
  total: number;
  completed: number;
  avg_diff: number | null;
}

// ─────────────────────────────────────────────────────────────
// DB helpers
// ─────────────────────────────────────────────────────────────

const num = (v: number | string): number =>
  typeof v === 'number' ? v : parseFloat(v);

function configFromRow(row: ChildConfigRow): PricingConfig {
  return {
    lookbackDays: row.lookback_days,
    weightCompletion: num(row.weight_completion),
    weightDifficulty: num(row.weight_difficulty),
    completionThresholdLow: num(row.completion_threshold_low),
    completionThresholdHigh: num(row.completion_threshold_high),
    minMultiplier: num(row.min_multiplier),
    maxMultiplier: num(row.max_multiplier),
    maxDailyChange: num(row.max_daily_change),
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
    `SELECT id, child_id, coins, base_coins FROM tasks WHERE child_id = ?`,
    [childId]
  );
  return rows as TaskRow[];
}

/**
 * Calcula señales para una tarea desde activity_log.
 *  - total      = días distintos en la ventana (= lookbackDays)
 *  - completed  = días distintos con al menos un complete
 *  - avg_diff   = promedio numérico del difficulty_feedback
 *                 (angry=-1, neutral=0, happy=+1)
 */
async function loadSignals(
  taskId: string,
  childId: number,
  lookbackDays: number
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
  return {
    total: lookbackDays,
    completed: Number(r?.completed ?? 0),
    avg_diff: r?.avg_diff === null || r?.avg_diff === undefined
      ? null
      : Number(r.avg_diff),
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

    // 2. Insertar en histórico (incluso 'no_change' es útil para
    //    auditar que el algoritmo se ejecutó)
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

    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

// ─────────────────────────────────────────────────────────────
// Núcleo: ejecutar el ajuste para un niño
// ─────────────────────────────────────────────────────────────

export async function runDailyAdjustmentForChild(
  configRow: ChildConfigRow
): Promise<{ processed: number; changed: number }> {
  const config = configFromRow(configRow);
  const tasks = await loadTasksForChild(configRow.child_id);

  let changed = 0;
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

      const signal = await loadSignals(task.id, task.child_id, config.lookbackDays);
      const completionRate = signal.total > 0 ? signal.completed / signal.total : 0;

      const result = calculateNewPrice(
        {
          taskId: task.id,
          baseCoins: base,
          currentCoins: task.coins,
          completionRate7d: completionRate,
          avgDifficulty: signal.avg_diff,
        },
        config
      );

      await persistAdjustment(task, result, signal);
      if (result.changed) changed++;
    } catch (err) {
      console.error(
        `[DynamicPricing] Error en task ${task.id} (child ${configRow.child_id}):`,
        err
      );
    }
  }

  invalidateTableCache('tasks');
  return { processed: tasks.length, changed };
}

/** Punto de entrada manual (botón "ejecutar ahora" en el dashboard parental). */
export async function runDailyAdjustmentForAllChildren(): Promise<void> {
  const configs = await loadConfigs();
  for (const cfg of configs) {
    try {
      const { processed, changed } = await runDailyAdjustmentForChild(cfg);
      console.warn(
        `[DynamicPricing] child ${cfg.child_id}: ${changed}/${processed} tareas ajustadas`
      );
    } catch (err) {
      console.error(`[DynamicPricing] child ${cfg.child_id} fallo:`, err);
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
export async function startDynamicPricingScheduler(): Promise<void> {
  let configs: ChildConfigRow[];
  try {
    configs = await loadConfigs();
  } catch (err) {
    console.error('[DynamicPricing] No pude cargar configs (¿migración pendiente?):', err);
    return;
  }

  // Si no hay configs (BD recién creada sin niños) registramos un job
  // global con defaults para que el sistema haga algo razonable.
  if (configs.length === 0) {
    const job = cron.schedule(
      '0 0 * * *',
      () => {
        runDailyAdjustmentForAllChildren().catch(err =>
          console.error('[DynamicPricing] Default job error:', err)
        );
      },
      { timezone: 'America/Santo_Domingo' }
    );
    scheduledTasks.set(-1, job);
    console.warn(
      `[DynamicPricing] Cron registrado (default 0 0 * * * America/Santo_Domingo). ` +
      `Pesos: w1=${DEFAULT_CONFIG.weightCompletion} w2=${DEFAULT_CONFIG.weightDifficulty}`
    );
    return;
  }

  for (const cfg of configs) {
    if (!cron.validate(cfg.cron_expression)) {
      console.error(
        `[DynamicPricing] Cron inválido para child ${cfg.child_id}: "${cfg.cron_expression}". Saltando.`
      );
      continue;
    }

    const job = cron.schedule(
      cfg.cron_expression,
      () => {
        runDailyAdjustmentForChild(cfg)
          .then(({ processed, changed }) => {
            console.warn(
              `[DynamicPricing] child ${cfg.child_id}: ${changed}/${processed} tareas ajustadas`
            );
          })
          .catch(err =>
            console.error(`[DynamicPricing] child ${cfg.child_id} job error:`, err)
          );
      },
      { timezone: cfg.cron_timezone || 'America/Santo_Domingo' }
    );

    scheduledTasks.set(cfg.child_id, job);
    console.warn(
      `[DynamicPricing] child ${cfg.child_id}: cron "${cfg.cron_expression}" (${cfg.cron_timezone})`
    );
  }
}

/** Detiene los jobs y los vuelve a registrar leyendo la configuración fresca. */
export async function reloadDynamicPricingScheduler(): Promise<void> {
  for (const job of scheduledTasks.values()) {
    job.stop();
  }
  scheduledTasks.clear();
  await startDynamicPricingScheduler();
}
