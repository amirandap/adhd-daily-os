import type { Router, Request, Response } from 'express';
import type { RowDataPacket, ResultSetHeader } from 'mysql2';
import type { PoolConnection } from 'mysql2/promise';
import {
  TABLES,
  getAllRecords,
  findRecordsByField,
  pool,
  type ChildStats
} from '../services/database.js';
import type { Reward } from '../types.js';
import { HomeAssistantService, type HomeAssistantAction } from '../services/homeassistant.service.js';
import { validateParams, schemas } from '../middleware/validation.js';
import { invalidateTableCache } from '../utils/cache.js';
import { strictLimiter } from '../middleware/rateLimiters.js';
import { ERROR_CODES, apiError, internalError } from '../errors.js';
import { getRewardPrerequisiteStatus } from '../services/rewardPrerequisites.js';
import { assertRoutineRewardAccess, getRoutineDayWindow, isRoutineModeRequest, ROUTINE_MODE_HEADER, RoutineError } from '../services/routine.js';
import { checkUnlockWindows, describeWindowBlock, parseUnlockWindows } from '../utils/rewardWindows.js';
import { logger } from '../utils/logger.js';
import { getBalance, runExclusiveForChild, toSqlUtc, withChildTransaction } from '../services/childBalance.js';
import { COOLDOWN_MS, UNDO_WINDOW_SECONDS, redeemCooldownMap, convertToReward } from './rewards-shared.js';
import { registerUndoRoutes } from './rewards-undo.js';
import { registerUnclaimRoute } from './rewards-unclaim.js';

interface RewardLimitsRow extends RowDataPacket {
  daily_redeem_limit: number | null;
  weekly_redeem_limit: number | null;
  global_redeem_limit: number | null;
  unlock_windows: unknown;
}

interface CountRow extends RowDataPacket {
  cnt: number | string;
}

interface PriceRow extends RowDataPacket {
  cost: number | string;
  base_cost: number | string | null;
  pricing_enabled: number | string;
}

/** Rechazo de negocio dentro de la sección exclusiva: revierte la transacción y responde con `respond`. */
class RedeemRejection extends Error {
  constructor(readonly respond: (res: Response) => unknown) {
    super('redeem rejected');
  }
}

const cooldownRejection = () => new RedeemRejection(res => apiError(
  res, 429, ERROR_CODES.COOLDOWN_ACTIVE,
  '¡Ya canjeaste este premio hace menos de 5 minutos! Espera un poco antes de volver a canjear.',
  { cooldownMinutes: 5 }
));

/**
 * Registra el canje de premios y su reversión (unclaim) en el router de rewards.
 * Se llama en el mismo punto donde estaban definidas para conservar el orden de matching.
 */
export function registerRedemptionRoutes(router: Router): void {
  registerUndoRoutes(router);
  registerUnclaimRoute(router);

  // POST /api/rewards/:id/redeem - Redeem a reward
  router.post('/:id/redeem', strictLimiter, validateParams(schemas.idParam), async (req: Request, res: Response) => {
    try {
      const childId = req.childId!;
      const { id: rewardId } = req.params;

      // Deja rastro de cada canje rechazado (ventana horaria, límites, cooldown, saldo…):
      // sin esto un 4xx no aparece en ningún log y no hay forma de saber por qué falló.
      res.on('finish', () => {
        if (res.statusCode < 400 || res.statusCode >= 500) return;
        logger.warn(
          `🚫 Canje rechazado: premio=${rewardId} child=${childId} status=${res.statusCode} code=${res.locals.apiErrorCode ?? 'desconocido'}`
        );
      });

      // 1. Get reward info
      const rewardRecords = await findRecordsByField<Reward>(TABLES.REWARDS, 'id', rewardId, true, childId);
      if (rewardRecords.length === 0) {
        return apiError(res, 404, ERROR_CODES.REWARD_NOT_FOUND, 'Ese premio no existe.');
      }

      const rewardFields = rewardRecords[0].fields;
      const rewardName = rewardFields.name;
      const rewardCategoryId = convertToReward(rewardRecords[0]).timeSlotId;
      // 2. Límites configurados del premio (los CONTEOS se hacen dentro del lock).
      // Query raw DB fields (snake_case) since the mapper may not include new columns yet
      const [rawReward] = await pool.execute<RewardLimitsRow[]>(
        `SELECT daily_redeem_limit, weekly_redeem_limit, global_redeem_limit, unlock_windows FROM rewards WHERE id = ? AND child_id = ?`,
        [rewardId, childId]
      );
      const rawFields: Partial<RewardLimitsRow> = rawReward[0] ?? {};
      const dailyLimit: number | null = rawFields.daily_redeem_limit ?? null;
      const weeklyLimit: number | null = rawFields.weekly_redeem_limit ?? null;
      const globalLimit: number | null = rawFields.global_redeem_limit ?? null;

      // Desde /horario el canje obedece el horario lineal; en la vista clásica no aplica.
      const routineMode = isRoutineModeRequest(req.header(ROUTINE_MODE_HEADER));
      // 2a. Ventana horaria de desbloqueo (ej. helado no antes de 2:15 PM).
      // Falla cerrado: si el JSON está corrupto no se deja canjear.
      let windowCheck;
      try {
        windowCheck = checkUnlockWindows(parseUnlockWindows(rawFields.unlock_windows));
      } catch (windowErr) {
        return internalError(res, 'Error evaluating reward unlock windows', windowErr);
      }
      if (!windowCheck.allowed) {
        return apiError(
          res, 403, ERROR_CODES.REWARD_LOCKED_BY_WINDOW,
          describeWindowBlock(windowCheck.applicable),
          { windows: windowCheck.applicable }
        );
      }

      const cooldownKey = `${rewardId}:${childId}`;

      // 3-8. Todo lo que decide si el canje procede (cooldown, límites, saldo) y
      // el débito ocurren dentro de la sección exclusiva por niño: cola en
      // memoria + transacción con `children … FOR UPDATE`. Así dos POST
      // simultáneos (doble toque) o un canje concurrente con un descompletar o
      // un castigo no pueden pasar los mismos chequeos. El débito se escribe
      // ANTES de disparar Home Assistant: nunca queda un canje gratis.
      let cooldownMarked = false;
      let redeemOutcome;
      try {
        redeemOutcome = await runExclusiveForChild(childId, async () => {
          // Trabajo previo con el pool: aún no se retiene ninguna conexión.
          await assertRoutineRewardAccess(childId, rewardCategoryId, routineMode);
          // Prerequisites cannot be bypassed by paying more coins.
          const requirementStatus = await getRewardPrerequisiteStatus(childId, rewardId);
          if (!requirementStatus.eligible) {
            throw new RedeemRejection(r => apiError(r, 409, ERROR_CODES.REWARD_PREREQUISITES_NOT_MET,
              'Antes de canjear este premio, completa tus actividades pendientes.',
              { missing: requirementStatus.missing }));
          }

          return withChildTransaction(childId, async connection => {
            const nowDate = new Date();
            const sqlNow = toSqlUtc(nowDate);

            // Cooldown anti doble toque (5 min por premio). Mapa en memoria +
            // fallback en BD para reinicios del servidor, ambos bajo el lock.
            const lastRedeemMs = redeemCooldownMap.get(cooldownKey) ?? 0;
            if (nowDate.getTime() - lastRedeemMs < COOLDOWN_MS) throw cooldownRejection();
            const [cooldownRows] = await connection.execute<CountRow[]>(
              `SELECT COUNT(*) AS cnt FROM activity_log
               WHERE reward_id = ? AND child_id = ? AND type = 'reward' AND action = 'redeem'
                 AND timestamp > ?`,
              [rewardId, childId, toSqlUtc(new Date(nowDate.getTime() - COOLDOWN_MS))]
            );
            if (Number(cooldownRows[0]?.cnt ?? 0) > 0) {
              redeemCooldownMap.set(cooldownKey, nowDate.getTime());
              throw cooldownRejection();
            }

            // Límites diario/semanal/global con el día LOCAL de la rutina
            // (no CURDATE() de la BD, que rueda a las 20:00 hora de Santo Domingo).
            if (dailyLimit !== null || weeklyLimit !== null) {
              const day = await getRoutineDayWindow(childId, nowDate, connection);
              if (dailyLimit !== null) {
                const [dailyRows] = await connection.execute<CountRow[]>(
                  `SELECT COUNT(*) AS cnt FROM activity_log
                   WHERE reward_id = ? AND child_id = ? AND type = 'reward'
                     AND coins_change < 0
                     AND timestamp >= ? AND timestamp < ?`,
                  [rewardId, childId, day.startUtc, day.endUtc]
                );
                const dailyCount = Number(dailyRows[0]?.cnt ?? 0);
                if (dailyCount >= dailyLimit) {
                  throw new RedeemRejection(r => apiError(
                    r, 429, ERROR_CODES.DAILY_LIMIT_REACHED,
                    `Ya canjeaste este premio ${dailyLimit} vez hoy. ¡Inténtalo mañana!`,
                    { dailyLimit, dailyCount }
                  ));
                }
              }
              if (weeklyLimit !== null) {
                // Últimos 7 días locales (hoy + 6 anteriores).
                const weekStart = (await getRoutineDayWindow(
                  childId, new Date(nowDate.getTime() - 6 * 24 * 3_600_000), connection
                )).startUtc;
                const [weeklyRows] = await connection.execute<CountRow[]>(
                  `SELECT COUNT(*) AS cnt FROM activity_log
                   WHERE reward_id = ? AND child_id = ? AND type = 'reward'
                     AND coins_change < 0
                     AND timestamp >= ?`,
                  [rewardId, childId, weekStart]
                );
                const weeklyCount = Number(weeklyRows[0]?.cnt ?? 0);
                if (weeklyCount >= weeklyLimit) {
                  throw new RedeemRejection(r => apiError(
                    r, 429, ERROR_CODES.WEEKLY_LIMIT_REACHED,
                    `Ya canjeaste este premio ${weeklyLimit} veces esta semana.`,
                    { weeklyLimit, weeklyCount }
                  ));
                }
              }
            }

            if (globalLimit !== null) {
              const [globalRows] = await connection.execute<CountRow[]>(
                `SELECT COUNT(*) AS cnt FROM activity_log
                 WHERE reward_id = ? AND child_id = ? AND type = 'reward'
                   AND coins_change < 0`,
                [rewardId, childId]
              );
              const globalCount = Number(globalRows[0]?.cnt ?? 0);
              if (globalCount >= globalLimit) {
                throw new RedeemRejection(r => apiError(
                  r, 429, ERROR_CODES.GLOBAL_LIMIT_REACHED,
                  'Este premio ya se canjeó el máximo de veces permitidas.',
                  { globalLimit, globalCount }
                ));
              }
            }

            // Precio vigente leído bajo lock (la caché de rewards puede estar vieja).
            const [costRows] = await connection.execute<RowDataPacket[]>(
              `SELECT cost FROM rewards WHERE id = ? AND child_id = ? FOR UPDATE`,
              [rewardId, childId]
            );
            const cost = costRows[0] ? Number(costRows[0].cost) : Number(rewardFields.cost);

            const balanceBefore = await getBalance(connection, childId);
            if (balanceBefore < cost) {
              throw new RedeemRejection(r => apiError(
                r, 400, ERROR_CODES.NOT_ENOUGH_COINS,
                `Te faltan ${cost - balanceBefore} monedas para este premio.`,
                { required: cost, available: balanceBefore }
              ));
            }

            // Marca el cooldown ya con todos los chequeos superados; si algo
            // falla después, el catch externo la desmarca.
            redeemCooldownMap.set(cooldownKey, nowDate.getTime());
            cooldownMarked = true;

            const [insert] = await connection.execute<ResultSetHeader>(
              `INSERT INTO activity_log
                 (child_id, type, action, reward_id, reward_name, coins_change, timestamp, created_at)
               VALUES (?, 'reward', 'redeem', ?, ?, ?, ?, ?)`,
              [childId, rewardId, rewardName, -cost, sqlNow, sqlNow]
            );

            const priceChanged = await applyRedeemPriceSpike(connection, rewardId, childId);

            return {
              cost,
              redemptionId: Number(insert.insertId),
              coinsRemaining: balanceBefore - cost,
              priceChanged
            };
          });
        });
      } catch (error) {
        if (cooldownMarked) redeemCooldownMap.delete(cooldownKey);
        if (error instanceof RedeemRejection) {
          error.respond(res);
          return;
        }
        throw error;
      }

      invalidateTableCache(TABLES.ACTIVITY_LOG);
      if (redeemOutcome.priceChanged) invalidateTableCache(TABLES.REWARDS);

      const { cost, coinsRemaining, redemptionId } = redeemOutcome;

      // Home Assistant DESPUÉS de escribir (y confirmar) el débito, y fuera del
      // lock de BD para no retener conexión durante una llamada de red. Si falla,
      // el débito se queda y el cliente recibe `requiresManualActivation`.
      // Always try server-side first; browser fallback is only for failed executions.
      let haActionExecuted = false;
      if (rewardFields.ha_action) {
        try {
          const haAction: HomeAssistantAction = JSON.parse(rewardFields.ha_action);
          logger.info(`🏠 Ejecutando acción de Home Assistant para premio ${rewardName}:`, haAction);
          haActionExecuted = await HomeAssistantService.executeAction(haAction);

          if (haActionExecuted) {
            logger.info(`✅ Acción de Home Assistant ejecutada exitosamente`);
          } else {
            logger.warn(`⚠️  Acción de Home Assistant falló, pero continuando con redención`);
          }
        } catch (error) {
          logger.error('❌ Error parseando o ejecutando ha_action:', error);
        }
      }

      // Get current stats (per-child, multi-tenant)
      const statsRecords = await getAllRecords<ChildStats>(TABLES.CHILD_STATS, { childId });
      const stats = statsRecords[0]?.fields ?? { tasks_completed: 0, current_streak: 0 };

      // Los premios con acción de Home Assistant tienen efecto físico que no se
      // puede deshacer: no se ofrece la opción (el endpoint también la rechaza).
      const undo = Number.isFinite(redemptionId) && !rewardFields.ha_action
        ? { redemptionId, windowSeconds: UNDO_WINDOW_SECONDS }
        : null;

      res.json({
        coinsSpent: cost,
        coinsRemaining,
        undo,
        tasksCompleted: stats.tasks_completed || 0,
        currentStreak: stats.current_streak || 0,
        homeAssistant: {
          executed: haActionExecuted,
          // Coins were already deducted but the physical/HA reward action did
          // not fire, so a human needs to activate it.
          requiresManualActivation: !!rewardFields.ha_action && !haActionExecuted
        }
      });
    } catch (error) {
      if (error instanceof RoutineError) {
        res.locals.apiErrorCode = error.code;
        return res.status(error.status).json({ code: error.code, error: error.code.toLowerCase(), message: error.message });
      }
      internalError(res, 'Error redeeming reward', error);
    }
  });
}

/**
 * Spike de precio ×1.5 por canje — APAGADO por defecto.
 *
 * Encarecía el premio en el acto para frenar el binge, y el cron nocturno
 * hacía el ÷1.5 inverso. La dirección era correcta como control de
 * saciación, pero deja el precio impredecible: un premio que subió a la
 * mañana sigue caro el resto del día sin que la niña vea cuándo baja, y
 * sin poder anticipar cuánto cuesta algo antes de decidir hacerlo.
 *
 * El control de saciación pasó a los límites explícitos de canje
 * (daily/weekly/global) y al cooldown de 5 minutos: ambos son reglas legibles
 * y no distorsionan el precio. Se conserva detrás del flag `rewards_enabled`
 * para poder reactivarlo.
 *
 * Corre DENTRO de la transacción del canje (fila de `rewards` ya bloqueada):
 * un único UPDATE atómico, sin leer-modificar-escribir. FALLA CERRADO: si la
 * columna no existe (migración 008 sin correr) o la consulta falla, NO se
 * aplica el spike y el canje ya cobrado sigue en pie.
 *
 * @returns true si el precio cambió (hay que invalidar la caché de rewards).
 */
async function applyRedeemPriceSpike(
  connection: PoolConnection,
  rewardId: string,
  childId: number
): Promise<boolean> {
  try {
    const REDEEM_MULTIPLIER = 1.5;
    const MAX_MULTIPLIER = 3.0; // cap at 3× base_cost

    const [priceRows] = await connection.execute<PriceRow[]>(
      `SELECT r.cost, r.base_cost, COALESCE(c.rewards_enabled, 0) AS pricing_enabled
         FROM rewards r
         LEFT JOIN dynamic_pricing_config c
           ON c.child_id = r.child_id AND c.enabled = 1
        WHERE r.id = ? AND r.child_id = ?`,
      [rewardId, childId]
    );
    const pr = priceRows[0];
    if (!pr || Number(pr.pricing_enabled) !== 1 || !(Number(pr.base_cost) > 0)) return false;

    const oldCost = Number(pr.cost);
    const baseCost = Number(pr.base_cost);
    const newCost = Math.min(
      Math.round(oldCost * REDEEM_MULTIPLIER),
      Math.round(baseCost * MAX_MULTIPLIER)
    );
    if (newCost === oldCost) return false;

    await connection.execute(
      `UPDATE rewards
          SET cost = LEAST(ROUND(cost * ${REDEEM_MULTIPLIER}), ROUND(base_cost * ${MAX_MULTIPLIER})),
              price_trend = 'up', last_price_change = NOW()
        WHERE id = ? AND child_id = ?`,
      [rewardId, childId]
    );
    // Audit trail
    await connection.execute(
      `INSERT INTO reward_price_history
         (reward_id, child_id, old_cost, new_cost, reason, delta)
       VALUES (?, ?, ?, ?, 'high_redemption', ?)`,
      [rewardId, childId, oldCost, newCost, ((newCost - oldCost) / oldCost).toFixed(4)]
    );
    return true;
  } catch (priceErr) {
    // Non-fatal — redemption already recorded, just log
    logger.warn(`[RewardPricing] Could not apply spike for ${rewardId}:`, priceErr);
    return false;
  }
}
