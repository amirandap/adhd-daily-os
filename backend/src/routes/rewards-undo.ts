import type { Router, Request, Response } from 'express';
import type { RowDataPacket, ResultSetHeader } from 'mysql2';
import { pool, TABLES } from '../services/database.js';
import { validateParams, schemas } from '../middleware/validation.js';
import { strictLimiter } from '../middleware/rateLimiters.js';
import { ERROR_CODES, apiError, internalError } from '../errors.js';
import { getNowUTC } from '../utils/dateUtils.js';
import { invalidateTableCache } from '../utils/cache.js';
import { logger } from '../utils/logger.js';
import { revertPriceSpike } from '../services/redemptionRevert.js';
import {
  COOLDOWN_MS,
  UNDO_AUDIT_ACTION,
  UNDO_WINDOW_SECONDS,
  redeemCooldownMap,
  runExclusiveForChild
} from './rewards-shared.js';

interface UndoCandidateRow extends RowDataPacket {
  id: number;
  reward_id: string | null;
  reward_name: string;
  coins_change: number | string;
  timestamp: Date | string;
  elapsed_ms: number | string;
  ha_action: string | null;
}

interface BalanceRow extends RowDataPacket {
  balance: number | string | null;
}

export type UndoOutcome =
  | { status: 'undone'; rewardName: string; coinsRefunded: number; coinsBalance: number; priceReverted: boolean }
  | { status: 'not_found' }
  | { status: 'expired' }
  | { status: 'not_undoable' };

/**
 * Deshace un canje dentro de la ventana de gracia. Todo ocurre bajo el mutex
 * por niño (el mismo de /redeem) y dentro de una transacción con SELECT … FOR
 * UPDATE, así que un doble toque o un canje concurrente no pueden intercalarse.
 *
 * Efectos revertidos: la fila de débito se borra (el saldo y los contadores
 * diario/semanal/global y el cooldown de BD se derivan de `activity_log`), se
 * libera el cooldown en memoria, y se restaura el spike de precio si aplica.
 * Se deja una fila de auditoría (`undo_redeem`, 0 monedas).
 */
export function undoRedemption(
  childId: number,
  organizationId: string | undefined,
  activityLogId: number
): Promise<UndoOutcome> {
  return runExclusiveForChild(childId, async (): Promise<UndoOutcome> => {
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();

      // Scoping multi-tenant: child_id siempre; organización si la sesión la trae.
      const orgClause = organizationId ? 'AND c.organization_id = ?' : '';
      const params: Array<number | string> = [activityLogId, childId];
      if (organizationId) params.push(organizationId);

      const [rows] = await connection.execute<UndoCandidateRow[]>(
        `SELECT a.id, a.reward_id, a.reward_name, a.coins_change, a.timestamp,
                TIMESTAMPDIFF(MICROSECOND, a.timestamp, NOW(3)) / 1000 AS elapsed_ms,
                r.ha_action
           FROM activity_log a
           JOIN children c ON c.id = a.child_id
           LEFT JOIN rewards r ON r.id = a.reward_id AND r.child_id = a.child_id
          WHERE a.id = ? AND a.child_id = ? ${orgClause}
            AND a.type = 'reward' AND a.action = 'redeem'
          FOR UPDATE`,
        params
      );
      const redemption = rows[0];
      if (!redemption) {
        await connection.rollback();
        return { status: 'not_found' };
      }

      if (Number(redemption.elapsed_ms) > UNDO_WINDOW_SECONDS * 1000) {
        await connection.rollback();
        return { status: 'expired' };
      }

      // Un premio con acción de Home Assistant ya tuvo un efecto físico que no
      // se puede deshacer: devolver las monedas sería recibirlo gratis.
      if (redemption.ha_action) {
        await connection.rollback();
        return { status: 'not_undoable' };
      }

      const coinsRefunded = -Number(redemption.coins_change);
      if (!(coinsRefunded > 0)) {
        await connection.rollback();
        return { status: 'not_undoable' };
      }

      const [delResult] = await connection.execute<ResultSetHeader>(
        `DELETE FROM activity_log WHERE id = ? AND child_id = ? AND type = 'reward' AND action = 'redeem'`,
        [activityLogId, childId]
      );
      if (delResult.affectedRows !== 1) {
        throw new Error('La fila de canje desapareció antes de poder deshacerla.');
      }

      const priceReverted = redemption.reward_id
        ? await revertPriceSpike(connection, childId, redemption.reward_id, redemption.timestamp)
        : false;

      const now = getNowUTC();
      await connection.execute(
        `INSERT INTO activity_log (child_id, type, action, reward_id, reward_name, coins_change, timestamp, created_at)
         VALUES (?, 'reward', ?, ?, ?, 0, ?, ?)`,
        [childId, UNDO_AUDIT_ACTION, redemption.reward_id, redemption.reward_name, now, now]
      );

      const [balanceRows] = await connection.execute<BalanceRow[]>(
        `SELECT COALESCE(SUM(coins_change), 0) AS balance FROM activity_log WHERE child_id = ?`,
        [childId]
      );

      await connection.commit();

      // Ya no hay canje que enfriar: sin esto la niña quedaría bloqueada 5 min
      // para volver a elegir el premio que acaba de deshacer.
      if (redemption.reward_id) {
        const cooldownKey = `${redemption.reward_id}:${childId}`;
        const lastMs = redeemCooldownMap.get(cooldownKey);
        if (lastMs !== undefined && Date.now() - lastMs < COOLDOWN_MS) {
          redeemCooldownMap.delete(cooldownKey);
        }
      }

      invalidateTableCache(TABLES.ACTIVITY_LOG);
      invalidateTableCache(TABLES.REWARDS);

      logger.info(
        `↩️ Canje deshecho: id=${activityLogId} child=${childId} premio=${redemption.reward_id ?? 'n/a'} monedas=${coinsRefunded}`
      );

      return {
        status: 'undone',
        rewardName: redemption.reward_name,
        coinsRefunded,
        coinsBalance: Number(balanceRows[0]?.balance ?? 0),
        priceReverted
      };
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  });
}

/**
 * POST /api/rewards/redemptions/:activityLogId/undo
 *
 * La niña (o un padre con sesión) deshace SU canje dentro de la ventana de
 * gracia. `childId` sale del token, nunca del body; un id ajeno, inexistente,
 * ya deshecho o ya devuelto por un padre responde igual (404) para no revelar
 * si el id existe en otro niño.
 */
export function registerUndoRoutes(router: Router): void {
  router.post(
    '/redemptions/:activityLogId/undo',
    strictLimiter,
    validateParams(schemas.activityLogIdParam),
    async (req: Request, res: Response) => {
      try {
        const childId = req.childId!;
        const outcome = await undoRedemption(childId, req.organizationId, Number(req.params.activityLogId));

        switch (outcome.status) {
          case 'not_found':
            return apiError(
              res, 404, ERROR_CODES.REDEMPTION_NOT_FOUND,
              'No encontramos esa compra: puede que ya la hayas deshecho o te la hayan devuelto.'
            );
          case 'expired':
            return apiError(
              res, 409, ERROR_CODES.REDEMPTION_UNDO_EXPIRED,
              'Ya pasó el tiempo para deshacer esta compra. Pídele a papá o mamá que te la devuelvan.',
              { windowSeconds: UNDO_WINDOW_SECONDS }
            );
          case 'not_undoable':
            return apiError(
              res, 409, ERROR_CODES.REDEMPTION_NOT_UNDOABLE,
              'Esta compra no se puede deshacer. Pídele a papá o mamá que te ayuden.'
            );
          case 'undone':
            return res.json({
              message: `Compra deshecha: "${outcome.rewardName}".`,
              rewardName: outcome.rewardName,
              coinsRefunded: outcome.coinsRefunded,
              coinsRemaining: outcome.coinsBalance,
              priceReverted: outcome.priceReverted
            });
        }
      } catch (error) {
        internalError(res, 'Error undoing reward redemption', error);
      }
    }
  );
}
