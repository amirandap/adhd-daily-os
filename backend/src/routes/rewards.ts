import { Router, Request, Response } from 'express';
import type { RowDataPacket, ResultSetHeader } from 'mysql2';
import type { z } from 'zod';
import { pool } from '../services/database.js';
import type { Reward } from '../types.js';
import { validateBody, validateParams, schemas } from '../middleware/validation.js';
import { mapFields } from '../utils/mappers.js';
import { isDuplicateKeyError } from '../utils/dbErrors.js';
import { ERROR_CODES, apiError, internalError } from '../errors.js';
import { getRewardPrerequisiteStatus } from '../services/rewardPrerequisites.js';
import { validateUnlockWindows } from '../utils/rewardWindows.js';
import { logger } from '../utils/logger.js';
import { toSqlUtc } from '../services/childBalance.js';
import { convertToReward, findReward, type RewardRow } from './rewards-shared.js';
import { registerPrerequisiteRoutes } from './rewards-prerequisites.js';
import { registerRedemptionRoutes } from './rewards-redemption.js';

type RewardInput = z.infer<typeof schemas.rewardData>;

type PriceHistoryRow = RowDataPacket & Record<string, unknown> & { id: number };

const router = Router();

interface RequirementRow extends RowDataPacket {
  reward_id: string;
}

// ============================================
// 🪙 DYNAMIC PRICING - REWARDS HISTORY
// (Defined BEFORE /:id routes so the static paths win the routing match)
// ============================================

// GET /api/rewards/price-history - Latest changes across all rewards (parental view)
router.get('/price-history', async (req: Request, res: Response) => {
  try {
    const childId = req.childId!;
    const limit = Math.min(parseInt(String(req.query.limit ?? '50'), 10) || 50, 500);
    const [rows] = await pool.execute<PriceHistoryRow[]>(
      `SELECT h.*, r.name AS reward_name, r.emoji AS reward_emoji
       FROM reward_price_history h
       LEFT JOIN rewards r ON r.id = h.reward_id
       WHERE h.child_id = ?
       ORDER BY h.created_at DESC
       LIMIT ?`,
      [childId, limit]
    );
    res.json(rows.map(row => mapFields<Record<string, unknown>>({ id: String(row.id), fields: row })));
  } catch (err) {
    internalError(res, 'Error fetching reward price history', err);
  }
});

// GET /api/rewards/:id/price-history - History for a single reward
router.get('/:id/price-history', validateParams(schemas.idParam), async (req: Request, res: Response) => {
  try {
    const childId = req.childId!;
    const { id } = req.params as Record<string, string>;
    const limit = Math.min(parseInt(String(req.query.limit ?? '30'), 10) || 30, 200);
    const [rows] = await pool.execute<PriceHistoryRow[]>(
      `SELECT * FROM reward_price_history
       WHERE reward_id = ? AND child_id = ?
       ORDER BY created_at DESC
       LIMIT ?`,
      [id, childId, limit]
    );
    res.json(rows.map(row => mapFields<Record<string, unknown>>({ id: String(row.id), fields: row })));
  } catch (err) {
    internalError(res, 'Error fetching reward price history', err);
  }
});

// GET /api/rewards - Get all rewards (ordenados por precio: mayor a menor)
router.get('/', async (req: Request, res: Response) => {
  try {
    const childId = req.childId!;
    logger.info('Fetching rewards from database...');
    const [records] = await pool.execute<RewardRow[]>(
      'SELECT * FROM rewards WHERE child_id = ? ORDER BY cost DESC',
      [childId]
    );

    const rewards: Reward[] = records.map(convertToReward);

    // Decorate only rewards with configured rules. The server remains authoritative
    // at redemption time; this status is strictly for kid-friendly UI.
    let requirementRows: RequirementRow[] = [];
    try {
      const [rows] = await pool.execute<RequirementRow[]>(
        "SELECT DISTINCT reward_id FROM reward_prerequisites WHERE child_id=? AND enabled=1",
        [childId]
      );
      requirementRows = rows;
    } catch (error) {
      if ((error as {code?:string})?.code !== 'ER_NO_SUCH_TABLE') throw error;
      logger.warn('[Prerequisites] Migration 010 not installed yet');
    }
    const statuses = await Promise.all(
      requirementRows.map(({reward_id}) =>
        getRewardPrerequisiteStatus(childId, reward_id)
      )
    );
    const statusMap = new Map(statuses.map(status => [status.rewardId, status]));
    logger.info('Mapped rewards:', rewards.length);
    res.json(rewards.map(reward => ({
      ...reward,
      prerequisiteStatus: statusMap.get(reward.id) ?? null
    })));
  } catch (error) {
    internalError(res, 'Error fetching rewards from database', error);
  }
});

// GET /api/rewards/:id - Get reward by ID
router.get('/:id', validateParams(schemas.idParam), async (req: Request, res: Response) => {
  try {
    const childId = req.childId!;
    const { id } = req.params as Record<string, string>;

    const record = await findReward(id, childId);

    if (!record) {
      return apiError(res, 404, ERROR_CODES.REWARD_NOT_FOUND, 'Ese premio no existe.');
    }

    const reward: Reward = convertToReward(record);

    res.json(reward);
  } catch (error) {
    internalError(res, 'Error fetching reward from database', error);
  }
});

// POST /api/rewards - Create new reward
router.post('/', validateBody(schemas.rewardData), async (req: Request, res: Response) => {
  try {
    const childId = req.childId!;
    const body: RewardInput = req.body;
    const { id, name, type, cost, emoji, categoryId, dailyRedeemLimit, weeklyRedeemLimit, globalRedeemLimit, unlockWindows } = body;

    const missing = ['id', 'name', 'type', 'emoji'].find(f => !body[f as keyof RewardInput])
      ?? (typeof cost !== 'number' ? 'cost' : undefined);
    if (missing) {
      return apiError(res, 400, ERROR_CODES.MISSING_REQUIRED_FIELDS, 'Faltan datos obligatorios del premio.', { field: missing });
    }

    const windowsError = unlockWindows ? validateUnlockWindows(unlockWindows) : null;
    if (windowsError) {
      return apiError(res, 400, ERROR_CODES.MISSING_REQUIRED_FIELDS, windowsError, { field: 'unlockWindows' });
    }

    // Verificar si ya existe
    if (await findReward(id as string, childId)) {
      return apiError(res, 409, ERROR_CODES.REWARD_ALREADY_EXISTS, 'Ya existe un premio con ese identificador.', { field: 'id' });
    }

    const now = toSqlUtc(new Date());

    await pool.execute(
      `INSERT INTO rewards
         (id, child_id, name, reward_type_id, time_slot_id, cost, emoji,
          daily_redeem_limit, weekly_redeem_limit, global_redeem_limit, unlock_windows, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id as string, childId, name, type, categoryId || 'premios', cost, emoji,
        dailyRedeemLimit ?? null, weeklyRedeemLimit ?? null, globalRedeemLimit ?? null,
        unlockWindows?.length ? JSON.stringify(unlockWindows) : null, now, now,
      ]
    );
    const created = (await findReward(id as string, childId)) as RewardRow;

    res.status(201).json(convertToReward(created));
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      // id is unique table-wide, not just per-child — this id is already
      // taken by a different child/family.
      return apiError(res, 409, ERROR_CODES.REWARD_ALREADY_EXISTS, 'Ya existe un premio con ese identificador.', { field: 'id' });
    }
    internalError(res, 'Error creating reward in database', error);
  }
});

// PUT /api/rewards/:id - Update reward
router.put('/:id', validateParams(schemas.idParam), validateBody(schemas.rewardData), async (req: Request, res: Response) => {
  try {
    const childId = req.childId!;
    const { id } = req.params as Record<string, string>;
    const body: RewardInput = req.body;
    const { name, type, cost, emoji, categoryId, haAction, dailyRedeemLimit, weeklyRedeemLimit, globalRedeemLimit, unlockWindows } = body;

    const missing = ['name', 'type', 'emoji'].find(f => !body[f as keyof RewardInput])
      ?? (typeof cost !== 'number' ? 'cost' : undefined);
    if (missing) {
      return apiError(res, 400, ERROR_CODES.MISSING_REQUIRED_FIELDS, 'Faltan datos obligatorios del premio.', { field: missing });
    }

    const windowsError = unlockWindows ? validateUnlockWindows(unlockWindows) : null;
    if (windowsError) {
      return apiError(res, 400, ERROR_CODES.MISSING_REQUIRED_FIELDS, windowsError, { field: 'unlockWindows' });
    }

    if (!(await findReward(id, childId))) {
      return apiError(res, 404, ERROR_CODES.REWARD_NOT_FOUND, 'Ese premio no existe.');
    }

    // Columnas fijas en código (nunca del cliente); los valores van enlazados.
    const sets: string[] = ['name = ?', 'reward_type_id = ?', 'time_slot_id = ?', 'cost = ?', 'emoji = ?'];
    const vals: Array<string | number | null> = [name, type as string, categoryId || 'premios', cost as number, emoji as string];
    if (haAction !== undefined) { sets.push('ha_action = ?'); vals.push(haAction); }
    if (dailyRedeemLimit !== undefined) { sets.push('daily_redeem_limit = ?'); vals.push(dailyRedeemLimit); }
    if (weeklyRedeemLimit !== undefined) { sets.push('weekly_redeem_limit = ?'); vals.push(weeklyRedeemLimit); }
    if (globalRedeemLimit !== undefined) { sets.push('global_redeem_limit = ?'); vals.push(globalRedeemLimit); }
    if (unlockWindows !== undefined) {
      sets.push('unlock_windows = ?');
      vals.push(unlockWindows?.length ? JSON.stringify(unlockWindows) : null);
    }
    sets.push('updated_at = ?');
    vals.push(toSqlUtc(new Date()));

    await pool.execute(
      `UPDATE rewards SET ${sets.join(', ')} WHERE id = ? AND child_id = ?`,
      [...vals, id, childId]
    );
    const updated = (await findReward(id, childId)) as RewardRow;

    res.json(convertToReward(updated));
  } catch (error) {
    internalError(res, 'Error updating reward in database', error);
  }
});

// DELETE /api/rewards/:id - Delete reward
router.delete('/:id', validateParams(schemas.idParam), async (req: Request, res: Response) => {
  try {
    const childId = req.childId!;
    const { id } = req.params as Record<string, string>;

    const [result] = await pool.execute<ResultSetHeader>(
      'DELETE FROM rewards WHERE id = ? AND child_id = ?',
      [id, childId]
    );
    if (result.affectedRows === 0) {
      return apiError(res, 404, ERROR_CODES.REWARD_NOT_FOUND, 'Ese premio no existe.');
    }

    res.status(204).end();
  } catch (error) {
    internalError(res, 'Error deleting reward from database', error);
  }
});

registerPrerequisiteRoutes(router);
registerRedemptionRoutes(router);

export default router;
