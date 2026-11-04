import { Router, Request, Response } from 'express';
import type { RowDataPacket } from 'mysql2';
import type { z } from 'zod';
import {
  TABLES,
  getAllRecords,
  findRecordsByField,
  createRecord,
  updateRecord,
  deleteRecord,
  pool
} from '../services/database.js';
import type { Reward } from '../types.js';
import { validateBody, validateParams, schemas } from '../middleware/validation.js';
import { mapFields, toSnakeCase } from '../utils/mappers.js';
import { isDuplicateKeyError } from '../utils/dbErrors.js';
import { ERROR_CODES, apiError, internalError } from '../errors.js';
import { getRewardPrerequisiteStatus } from '../services/rewardPrerequisites.js';
import { validateUnlockWindows } from '../utils/rewardWindows.js';
import { logger } from '../utils/logger.js';
import { convertToReward } from './rewards-shared.js';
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
    const { id } = req.params;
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
    const records = await getAllRecords<Reward>(TABLES.REWARDS, {
      sort: [
        { field: 'cost', direction: 'desc' }
      ],
      childId
    });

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
    const { id } = req.params;

    const records = await findRecordsByField<Reward>(TABLES.REWARDS, 'id', id, true, childId);

    if (records.length === 0) {
      return apiError(res, 404, ERROR_CODES.REWARD_NOT_FOUND, 'Ese premio no existe.');
    }

    const reward: Reward = convertToReward(records[0]);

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
    const existing = await findRecordsByField<Reward>(TABLES.REWARDS, 'id', id as string, true, childId);
    if (existing.length > 0) {
      return apiError(res, 409, ERROR_CODES.REWARD_ALREADY_EXISTS, 'Ya existe un premio con ese identificador.', { field: 'id' });
    }

    const now = new Date().toISOString();
    
    const dbRecord = toSnakeCase({
      id,
      name,
      rewardTypeId: type,
      timeSlotId: categoryId || 'premios',
      cost,
      emoji,
      dailyRedeemLimit: dailyRedeemLimit ?? null,
      weeklyRedeemLimit: weeklyRedeemLimit ?? null,
      globalRedeemLimit: globalRedeemLimit ?? null,
      unlockWindows: unlockWindows?.length ? JSON.stringify(unlockWindows) : null,
      createdAt: now,
      updatedAt: now
    });
    
    const created = await createRecord<Reward>(TABLES.REWARDS, dbRecord as Partial<Reward>, childId);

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
    const { id } = req.params;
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

    const existing = await findRecordsByField<Reward>(TABLES.REWARDS, 'id', id, true, childId);
    if (existing.length === 0) {
      return apiError(res, 404, ERROR_CODES.REWARD_NOT_FOUND, 'Ese premio no existe.');
    }

    const recordId = existing[0].id;
    const now = new Date().toISOString();

    const dbUpdate = toSnakeCase({
      name,
      rewardTypeId: type,
      timeSlotId: categoryId || 'premios',
      cost,
      emoji,
      ...(haAction !== undefined && { haAction }),
      ...(dailyRedeemLimit !== undefined && { dailyRedeemLimit }),
      ...(weeklyRedeemLimit !== undefined && { weeklyRedeemLimit }),
      ...(globalRedeemLimit !== undefined && { globalRedeemLimit }),
      ...(unlockWindows !== undefined && {
        unlockWindows: unlockWindows?.length ? JSON.stringify(unlockWindows) : null,
      }),
      updatedAt: now
    });

    const updated = await updateRecord<Reward>(TABLES.REWARDS, recordId, dbUpdate as Partial<Reward>, false, childId);

    res.json(convertToReward(updated));
  } catch (error) {
    internalError(res, 'Error updating reward in database', error);
  }
});

// DELETE /api/rewards/:id - Delete reward
router.delete('/:id', validateParams(schemas.idParam), async (req: Request, res: Response) => {
  try {
    const childId = req.childId!;
    const { id } = req.params;

    const existing = await findRecordsByField<Reward>(TABLES.REWARDS, 'id', id, true, childId);
    if (existing.length === 0) {
      return apiError(res, 404, ERROR_CODES.REWARD_NOT_FOUND, 'Ese premio no existe.');
    }

    const recordId = existing[0].id;

    await deleteRecord(TABLES.REWARDS, recordId, childId);

    res.status(204).end();
  } catch (error) {
    internalError(res, 'Error deleting reward from database', error);
  }
});

registerPrerequisiteRoutes(router);
registerRedemptionRoutes(router);

export default router;
