import type { Router, Request, Response } from 'express';
import type { RowDataPacket, ResultSetHeader } from 'mysql2';
import {
  TABLES,
  getAllRecords,
  findRecordsByField,
  createRecord,
  sumField,
  pool,
  type ActivityLog,
  type ChildStats
} from '../services/database.js';
import type { Reward } from '../types.js';
import { getNowUTC } from '../utils/dateUtils.js';
import { HomeAssistantService, type HomeAssistantAction } from '../services/homeassistant.service.js';
import { validateParams, schemas } from '../middleware/validation.js';
import { requireParentOrg } from '../middleware/auth.js';
import { toSnakeCase } from '../utils/mappers.js';
import { invalidateTableCache } from '../utils/cache.js';
import { strictLimiter } from '../middleware/rateLimiters.js';
import { ERROR_CODES, apiError, internalError } from '../errors.js';
import { getRewardPrerequisiteStatus } from '../services/rewardPrerequisites.js';
import { assertRoutineRewardAccess, isRoutineModeRequest, ROUTINE_MODE_HEADER, RoutineError } from '../services/routine.js';
import { checkUnlockWindows, describeWindowBlock, parseUnlockWindows } from '../utils/rewardWindows.js';
import { logger } from '../utils/logger.js';
import { COOLDOWN_MS, redeemCooldownMap, runExclusiveForChild, convertToReward } from './rewards-shared.js';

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

interface RedemptionRow extends RowDataPacket {
  id: number;
  reward_id: string;
  reward_name: string;
  coins_change: number | string;
  timestamp: Date | string;
}

interface PriceHistoryRow extends RowDataPacket {
  id: number;
  old_cost: number | string;
  new_cost: number | string;
}

interface CostRow extends RowDataPacket {
  cost: number | string;
}

/**
 * Registra el canje de premios y su reversión (unclaim) en el router de rewards.
 * Se llama en el mismo punto donde estaban definidas para conservar el orden de matching.
 */
export function registerRedemptionRoutes(router: Router): void {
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
      const cost = rewardFields.cost;
      const rewardName = rewardFields.name;
      const rewardCategoryId = convertToReward(rewardRecords[0]).timeSlotId;
      // 2. Check redeem limits before deducting coins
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
      await assertRoutineRewardAccess(childId, rewardCategoryId, routineMode);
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

      if (dailyLimit !== null) {
        const [dailyRows] = await pool.execute<CountRow[]>(
          `SELECT COUNT(*) AS cnt FROM activity_log
           WHERE reward_id = ? AND child_id = ? AND type = 'reward'
             AND coins_change < 0
             AND DATE(timestamp) = CURDATE()`,
          [rewardId, childId]
        );
        const dailyCount = Number(dailyRows[0]?.cnt ?? 0);
        if (dailyCount >= dailyLimit) {
          return apiError(
            res, 429, ERROR_CODES.DAILY_LIMIT_REACHED,
            `Ya canjeaste este premio ${dailyLimit} vez hoy. ¡Inténtalo mañana!`,
            { dailyLimit, dailyCount }
          );
        }
      }

      if (weeklyLimit !== null) {
        const [weeklyRows] = await pool.execute<CountRow[]>(
          `SELECT COUNT(*) AS cnt FROM activity_log
           WHERE reward_id = ? AND child_id = ? AND type = 'reward'
             AND coins_change < 0
             AND timestamp >= DATE_SUB(CURDATE(), INTERVAL 6 DAY)`,
          [rewardId, childId]
        );
        const weeklyCount = Number(weeklyRows[0]?.cnt ?? 0);
        if (weeklyCount >= weeklyLimit) {
          return apiError(
            res, 429, ERROR_CODES.WEEKLY_LIMIT_REACHED,
            `Ya canjeaste este premio ${weeklyLimit} veces esta semana.`,
            { weeklyLimit, weeklyCount }
          );
        }
      }

      if (globalLimit !== null) {
        const [globalRows] = await pool.execute<CountRow[]>(
          `SELECT COUNT(*) AS cnt FROM activity_log
           WHERE reward_id = ? AND child_id = ? AND type = 'reward'
             AND coins_change < 0`,
          [rewardId, childId]
        );
        const globalCount = Number(globalRows[0]?.cnt ?? 0);
        if (globalCount >= globalLimit) {
          return apiError(
            res, 429, ERROR_CODES.GLOBAL_LIMIT_REACHED,
            'Este premio ya se canjeó el máximo de veces permitidas.',
            { globalLimit, globalCount }
          );
        }
      }

      // 2b. Anti-double-tap cooldown: same reward can't be redeemed within 5 minutes.
      // Read-only check here (no mark yet) — marking the map before we know the
      // redeem will actually proceed would block the child for 5 min on a redeem
      // that failed for insufficient coins. The DB check is the persistent
      // fallback for server restarts (it derives cooldown from the redeem's own
      // activity_log row, so it stays correct without a separate write).
      const cooldownKey = `${rewardId}:${childId}`;
      const lastRedeemMs = redeemCooldownMap.get(cooldownKey) ?? 0;
      if (Date.now() - lastRedeemMs < COOLDOWN_MS) {
        return apiError(
          res, 429, ERROR_CODES.COOLDOWN_ACTIVE,
          '¡Ya canjeaste este premio hace menos de 5 minutos! Espera un poco antes de volver a canjear.',
          { cooldownMinutes: 5 }
        );
      }

      const [cooldownRows] = await pool.execute<CountRow[]>(
        `SELECT COUNT(*) AS cnt FROM activity_log
         WHERE reward_id = ? AND child_id = ? AND type = 'reward' AND action = 'redeem'
           AND timestamp > NOW() - INTERVAL 5 MINUTE`,
        [rewardId, childId]
      );
      const recentRedeems = Number(cooldownRows[0]?.cnt ?? 0);
      if (recentRedeems > 0) {
        // DB confirms cooldown active (e.g. after server restart); sync map entry
        redeemCooldownMap.set(cooldownKey, Date.now());
        return apiError(
          res, 429, ERROR_CODES.COOLDOWN_ACTIVE,
          '¡Ya canjeaste este premio hace menos de 5 minutos! Espera un poco antes de volver a canjear.',
          { cooldownMinutes: 5 }
        );
      }

      // 3. Get current stats (per-child, multi-tenant)
      const statsRecords = await getAllRecords<ChildStats>(TABLES.CHILD_STATS, { childId });
      const stats = statsRecords[0]?.fields ?? { tasks_completed: 0, current_streak: 0 };

      // Prerequisites cannot be bypassed by paying more coins.
      const requirementStatus = await getRewardPrerequisiteStatus(childId, rewardId);
      if (!requirementStatus.eligible) {
        return apiError(res, 409, ERROR_CODES.REWARD_PREREQUISITES_NOT_MET,
          'Antes de canjear este premio, completa tus actividades pendientes.',
          { missing: requirementStatus.missing });
      }

      // 4. Calculate available coins from activity_log (source of truth) — fast
      // pre-check so an obviously-broke child fails without waiting on the
      // per-child queue below.
      const availableCoins = await sumField(TABLES.ACTIVITY_LOG, 'coins_change', { child_id: childId });

      // 5. Check if user has enough coins
      if (availableCoins < cost) {
        return apiError(
          res, 400, ERROR_CODES.NOT_ENOUGH_COINS,
          `Te faltan ${cost - availableCoins} monedas para este premio.`,
          { required: cost, available: availableCoins }
        );
      }

      // 6-8. Serialize per child: re-verify the balance, execute Home Assistant,
      // mark the cooldown, and record the debit — all inside the same-child
      // mutex. This closes the race where two redeems of DIFFERENT rewards for
      // the same child both pass the balance pre-check above before either has
      // written its debit (the pre-check alone is not atomic with the insert).
      const redeemOutcome = await runExclusiveForChild(childId, async () => {
        await assertRoutineRewardAccess(childId, rewardCategoryId, routineMode);
        // Re-check so a requirement undone during purchase
        // does not authorize Home Assistant or deduct any coins.
        const currentRequirements = await getRewardPrerequisiteStatus(childId, rewardId);
        if (!currentRequirements.eligible) {
          return { committed: false as const, missingRequirements: currentRequirements.missing };
        }
        const balanceAtCommit = await sumField(TABLES.ACTIVITY_LOG, 'coins_change', { child_id: childId });
        if (balanceAtCommit < cost) {
          return { committed: false as const, available: balanceAtCommit };
        }

        // Mark cooldown only now that the redeem is actually going to proceed.
        redeemCooldownMap.set(cooldownKey, Date.now());

        // Execute Home Assistant action if exists.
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

        const now = getNowUTC();

        // Create activity log entry for reward redemption
        const activityData = toSnakeCase({
          type: 'reward',
          action: 'redeem',
          rewardId,
          rewardName,
          coinsChange: -cost,
          timestamp: now,
          createdAt: now
        });

        await createRecord<ActivityLog>(TABLES.ACTIVITY_LOG, activityData, childId);

        return {
          committed: true as const,
          haActionExecuted,
          coinsRemaining: balanceAtCommit - cost
        };
      });

      if (!redeemOutcome.committed) {
        if ('missingRequirements' in redeemOutcome) {
          return apiError(res, 409, ERROR_CODES.REWARD_PREREQUISITES_NOT_MET,
            'Antes de canjear este premio, completa tus actividades pendientes.',
            { missing: redeemOutcome.missingRequirements });
        }
        return apiError(
          res, 400, ERROR_CODES.NOT_ENOUGH_COINS,
          `Te faltan ${cost - redeemOutcome.available} monedas para este premio.`,
          { required: cost, available: redeemOutcome.available }
        );
      }

      const { haActionExecuted, coinsRemaining } = redeemOutcome;

      // ── Spike de precio ×1.5 por canje — APAGADO por defecto ────────────────
      //
      // Encarecía el premio en el acto para frenar el binge, y el cron nocturno
      // hacía el ÷1.5 inverso. La dirección era correcta como control de
      // saciación, pero deja el precio impredecible: un premio que subió a la
      // mañana sigue caro el resto del día sin que la niña vea cuándo baja, y
      // sin poder anticipar cuánto cuesta algo antes de decidir hacerlo.
      //
      // El control de saciación pasó a los límites explícitos de canje
      // (daily/weekly/global, chequeados arriba) y al cooldown de 5 minutos:
      // ambos son reglas legibles y no distorsionan el precio.
      //
      // Se conserva detrás del flag `rewards_enabled` para poder reactivarlo.
      // FALLA CERRADO: si la columna no existe (migración 008 sin correr) o la
      // consulta falla, NO se aplica el spike.
      try {
        const REDEEM_MULTIPLIER = 1.5;
        const MAX_MULTIPLIER    = 3.0;   // cap at 3× base_cost

        const [priceRows] = await pool.execute<PriceRow[]>(
          `SELECT r.cost, r.base_cost, COALESCE(c.rewards_enabled, 0) AS pricing_enabled
             FROM rewards r
             LEFT JOIN dynamic_pricing_config c
               ON c.child_id = r.child_id AND c.enabled = 1
            WHERE r.id = ? AND r.child_id = ?`,
          [rewardId, childId]
        );
        const pr = priceRows[0];

        if (pr && Number(pr.pricing_enabled) === 1 && Number(pr.base_cost) > 0) {
          const oldCost = Number(pr.cost);
          const baseCost = Number(pr.base_cost);
          const newCost  = Math.min(
            Math.round(oldCost * REDEEM_MULTIPLIER),
            Math.round(baseCost * MAX_MULTIPLIER)
          );

          if (newCost !== oldCost) {
            await pool.execute(
              `UPDATE rewards SET cost = ?, price_trend = 'up', last_price_change = NOW() WHERE id = ? AND child_id = ?`,
              [newCost, rewardId, childId]
            );
            // Audit trail
            await pool.execute(
              `INSERT INTO reward_price_history
                 (reward_id, child_id, old_cost, new_cost, reason, delta)
               VALUES (?, ?, ?, ?, 'high_redemption', ?)`,
              [rewardId, childId, oldCost, newCost,
               ((newCost - oldCost) / oldCost).toFixed(4)]
            );
          }
        }
      } catch (priceErr) {
        // Non-fatal — redemption already recorded, just log
        logger.warn(`[RewardPricing] Could not apply spike for ${rewardId}:`, priceErr);
      }
      // ─────────────────────────────────────────────────────────────────────────

      res.json({
        coinsSpent: cost,
        coinsRemaining,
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

  /**
   * POST /api/rewards/redemptions/:activityLogId/unclaim
   *
   * Revierte un canje accidental. Solo padres (requireParentOrg) — un niño no
   * puede devolverse su propio premio. Borra la fila de `activity_log`: como el
   * balance es SUM(coins_change), eso ya devuelve las monedas y restaura los
   * contadores de límite diario/semanal/global (derivados de esa misma tabla).
   *
   * Si ese canje disparó el spike de precio dinámico (×1.5) Y nadie volvió a
   * canjear el mismo premio desde entonces (el `cost` actual sigue siendo
   * exactamente ese spike), también se revierte `rewards.cost`. Si hubo canjes
   * posteriores, no se toca el precio — reconstruir la cadena sería impreciso;
   * solo se refunden las monedas.
   */
  router.post(
    '/redemptions/:activityLogId/unclaim',
    requireParentOrg,
    validateParams(schemas.activityLogIdParam),
    async (req: Request, res: Response) => {
      try {
        const childId = req.childId!;
        const activityLogId = Number(req.params.activityLogId);

        const [rows] = await pool.execute<RedemptionRow[]>(
          `SELECT id, reward_id, reward_name, coins_change, timestamp
             FROM activity_log
            WHERE id = ? AND child_id = ? AND type = 'reward' AND action = 'redeem'`,
          [activityLogId, childId]
        );
        const redemption = rows[0];
        if (!redemption) {
          return apiError(
            res, 404, ERROR_CODES.REDEMPTION_NOT_FOUND,
            'No se encontró ese canje (puede que ya haya sido devuelto).'
          );
        }

        const connection = await pool.getConnection();
        let priceReverted = false;
        try {
          await connection.beginTransaction();

          const [delResult] = await connection.execute<ResultSetHeader>(
            `DELETE FROM activity_log WHERE id = ? AND child_id = ? AND type = 'reward' AND action = 'redeem'`,
            [activityLogId, childId]
          );
          if (delResult.affectedRows !== 1) {
            throw new Error('La fila de canje desapareció antes de poder revertirla.');
          }

          const [histRows] = await connection.execute<PriceHistoryRow[]>(
            `SELECT id, old_cost, new_cost FROM reward_price_history
              WHERE reward_id = ? AND child_id = ? AND reason = 'high_redemption'
                AND created_at BETWEEN ? AND DATE_ADD(?, INTERVAL 10 SECOND)
              ORDER BY created_at DESC LIMIT 1`,
            [redemption.reward_id, childId, redemption.timestamp, redemption.timestamp]
          );
          const hist = histRows[0];

          if (hist) {
            const [curRows] = await connection.execute<CostRow[]>(
              `SELECT cost FROM rewards WHERE id = ? AND child_id = ?`,
              [redemption.reward_id, childId]
            );
            const currentCost = Number(curRows[0]?.cost);
            if (currentCost === Number(hist.new_cost)) {
              await connection.execute(
                `UPDATE rewards SET cost = ?, price_trend = 'down', last_price_change = NOW() WHERE id = ? AND child_id = ?`,
                [hist.old_cost, redemption.reward_id, childId]
              );
              await connection.execute(`DELETE FROM reward_price_history WHERE id = ?`, [hist.id]);
              priceReverted = true;
            }
          }

          await connection.commit();
        } catch (txErr) {
          await connection.rollback();
          throw txErr;
        } finally {
          connection.release();
        }

        invalidateTableCache(TABLES.ACTIVITY_LOG);
        invalidateTableCache(TABLES.REWARDS);

        const coinsRefunded = -Number(redemption.coins_change);
        res.json({
          message: `Se devolvió "${redemption.reward_name}".`,
          rewardName: redemption.reward_name,
          coinsRefunded,
          priceReverted
        });
      } catch (error) {
        internalError(res, 'Error unclaiming reward redemption', error);
      }
    }
  );
}
