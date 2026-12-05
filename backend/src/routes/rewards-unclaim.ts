import type { Router, Request, Response } from 'express';
import type { RowDataPacket, ResultSetHeader } from 'mysql2';
import { TABLES } from '../services/database.js';
import { validateParams, schemas } from '../middleware/validation.js';
import { requireParentOrg } from '../middleware/auth.js';
import { invalidateTableCache } from '../utils/cache.js';
import { ERROR_CODES, apiError, internalError } from '../errors.js';
import { revertPriceSpike } from '../services/redemptionRevert.js';
import { withChildLock, toSqlUtc } from '../services/childBalance.js';
import { logger } from '../utils/logger.js';
import { UNDO_AUDIT_ACTION, redeemCooldownMap } from './rewards-shared.js';

interface RedemptionRow extends RowDataPacket {
  id: number;
  reward_id: string | null;
  reward_name: string;
  coins_change: number | string;
  timestamp: Date | string;
}

type UnclaimOutcome =
  | { found: false }
  | { found: true; rewardId: string | null; rewardName: string; coinsRefunded: number; priceReverted: boolean };

/**
 * POST /api/rewards/redemptions/:activityLogId/unclaim
 *
 * Revierte un canje accidental. Solo padres (requireParentOrg) — un niño no
 * puede devolverse su propio premio. Borra la fila de `activity_log`: como el
 * balance es SUM(coins_change), eso ya devuelve las monedas y restaura los
 * contadores de límite diario/semanal/global (derivados de esa misma tabla).
 * Corre bajo el mismo lock por niño que canje/deshacer/castigo y deja una fila
 * de auditoría (`undo_redeem`, 0 monedas), igual que el deshacer de la niña.
 *
 * Si ese canje disparó el spike de precio dinámico (×1.5) Y nadie volvió a
 * canjear el mismo premio desde entonces (el `cost` actual sigue siendo
 * exactamente ese spike), también se revierte `rewards.cost`. Si hubo canjes
 * posteriores, no se toca el precio — reconstruir la cadena sería impreciso;
 * solo se refunden las monedas.
 */
export function registerUnclaimRoute(router: Router): void {
  router.post(
    '/redemptions/:activityLogId/unclaim',
    requireParentOrg,
    validateParams(schemas.activityLogIdParam),
    async (req: Request, res: Response) => {
      try {
        const childId = req.childId!;
        const activityLogId = Number(req.params.activityLogId);

        const outcome = await withChildLock<UnclaimOutcome>(childId, async connection => {
          const [rows] = await connection.execute<RedemptionRow[]>(
            `SELECT id, reward_id, reward_name, coins_change, timestamp
               FROM activity_log
              WHERE id = ? AND child_id = ? AND type = 'reward' AND action = 'redeem'
              FOR UPDATE`,
            [activityLogId, childId]
          );
          const redemption = rows[0];
          if (!redemption) return { found: false };

          const [delResult] = await connection.execute<ResultSetHeader>(
            `DELETE FROM activity_log WHERE id = ? AND child_id = ? AND type = 'reward' AND action = 'redeem'`,
            [activityLogId, childId]
          );
          if (delResult.affectedRows !== 1) return { found: false };

          const priceReverted = redemption.reward_id
            ? await revertPriceSpike(connection, childId, redemption.reward_id, redemption.timestamp)
            : false;

          const now = toSqlUtc(new Date());
          await connection.execute(
            `INSERT INTO activity_log (child_id, type, action, reward_id, reward_name, coins_change, timestamp, created_at)
             VALUES (?, 'reward', ?, ?, ?, 0, ?, ?)`,
            [childId, UNDO_AUDIT_ACTION, redemption.reward_id, redemption.reward_name, now, now]
          );

          return {
            found: true,
            rewardId: redemption.reward_id,
            rewardName: redemption.reward_name,
            coinsRefunded: -Number(redemption.coins_change),
            priceReverted
          };
        });

        if (!outcome.found) {
          return apiError(
            res, 404, ERROR_CODES.REDEMPTION_NOT_FOUND,
            'No se encontró ese canje (puede que ya haya sido devuelto).'
          );
        }

        // Ya no hay canje que enfriar: sin esto el premio seguiría bloqueado 5 min.
        if (outcome.rewardId) redeemCooldownMap.delete(`${outcome.rewardId}:${childId}`);

        invalidateTableCache(TABLES.ACTIVITY_LOG);
        invalidateTableCache(TABLES.REWARDS);

        logger.info(`↩️ Canje devuelto por un padre: id=${activityLogId} child=${childId} monedas=${outcome.coinsRefunded}`);
        res.json({
          message: `Se devolvió "${outcome.rewardName}".`,
          rewardName: outcome.rewardName,
          coinsRefunded: outcome.coinsRefunded,
          priceReverted: outcome.priceReverted
        });
      } catch (error) {
        internalError(res, 'Error unclaiming reward redemption', error);
      }
    }
  );
}
