import { Router, Request, Response } from 'express';
import {
  TABLES,
  DEFAULT_CHILD_ID,
  getAllRecords,
  findRecordsByField,
  createRecord,
  updateRecord,
  deleteRecord,
  sumField,
  pool,
  type ActivityLog,
  type UserStats
} from '../services/database.js';
import type { Reward } from '../types.js';
import { getNowUTC } from '../utils/dateUtils.js';
import { HomeAssistantService } from '../services/homeassistant.service.js';
import { validateBody, validateParams, schemas } from '../middleware/validation.js';
import { mapFields, toSnakeCase } from '../utils/mappers.js';

const router = Router();

// Convert database record to Reward interface (using mappers)
const convertToReward = (record: { id: string; fields: any }): Reward => {
  const reward = mapFields<Reward>(record);
  
  // Helper for extracting first element from arrays (for Link to another record fields)
  const getFirstOrEmpty = (value: string | string[] | undefined): string => {
    if (!value) return '';
    if (Array.isArray(value)) return value[0] || '';
    return value;
  };
  
  // Extract record IDs if they are arrays
  const rewardTypeRecordId = getFirstOrEmpty(reward.rewardTypeId);
  const timeSlotRecordId = getFirstOrEmpty(reward.timeSlotId);
  
  // Parse Home Assistant action if exists
  let homeAssistantAction = undefined;
  if (reward.ha_action) {
    try {
      homeAssistantAction = JSON.parse(reward.ha_action);
    } catch (error) {
      console.error('Error parsing ha_action JSON:', error);
    }
  }
  
  return {
    ...reward,
    rewardTypeId: rewardTypeRecordId,
    timeSlotId: timeSlotRecordId,
    homeAssistantAction
  };
};

// ============================================
// 🪙 DYNAMIC PRICING - REWARDS HISTORY
// (Defined BEFORE /:id routes so the static paths win the routing match)
// ============================================

// GET /api/rewards/price-history - Latest changes across all rewards (parental view)
router.get('/price-history', async (req: Request, res: Response) => {
  try {
    const limit = Math.min(parseInt(String(req.query.limit ?? '50'), 10) || 50, 500);
    const [rows] = await pool.execute(
      `SELECT h.*, r.name AS reward_name, r.emoji AS reward_emoji
       FROM reward_price_history h
       LEFT JOIN rewards r ON r.id = h.reward_id
       WHERE h.child_id = ?
       ORDER BY h.applied_at DESC
       LIMIT ?`,
      [DEFAULT_CHILD_ID, limit]
    );
    res.json((rows as any[]).map(row => mapFields<any>({ id: String(row.id), fields: row })));
  } catch (err) {
    console.error('Error fetching reward price history:', err);
    res.status(500).json({ error: 'Failed to fetch reward price history' });
  }
});

// GET /api/rewards/:id/price-history - History for a single reward
router.get('/:id/price-history', validateParams(schemas.idParam), async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const limit = Math.min(parseInt(String(req.query.limit ?? '30'), 10) || 30, 200);
    const [rows] = await pool.execute(
      `SELECT * FROM reward_price_history
       WHERE reward_id = ? AND child_id = ?
       ORDER BY applied_at DESC
       LIMIT ?`,
      [id, DEFAULT_CHILD_ID, limit]
    );
    res.json((rows as any[]).map(row => mapFields<any>({ id: String(row.id), fields: row })));
  } catch (err) {
    console.error('Error fetching reward price history:', err);
    res.status(500).json({ error: 'Failed to fetch reward price history' });
  }
});

// GET /api/rewards - Get all rewards (ordenados por precio: mayor a menor)
router.get('/', async (req: Request, res: Response) => {
  try {
    console.log('Fetching rewards from database...');
    const records = await getAllRecords<Reward>(TABLES.REWARDS, {
      sort: [
        { field: 'cost', direction: 'desc' }
      ]
    });

    const rewards: Reward[] = records.map(convertToReward);

    console.log('Mapped rewards:', rewards.length);
    res.json(rewards);
  } catch (error) {
    console.error('Error fetching rewards from database:', error);
    res.status(500).json({ error: 'Failed to fetch rewards' });
  }
});

// GET /api/rewards/:id - Get reward by ID
router.get('/:id', validateParams(schemas.idParam), async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    
    const records = await findRecordsByField<Reward>(TABLES.REWARDS, 'id', id);

    if (records.length === 0) {
      return res.status(404).json({ error: 'Reward not found' });
    }

    const reward: Reward = convertToReward(records[0]);

    res.json(reward);
  } catch (error) {
    console.error('Error fetching reward from database:', error);
    res.status(500).json({ error: 'Failed to fetch reward' });
  }
});

// POST /api/rewards - Create new reward
router.post('/', validateBody(schemas.rewardData), async (req: Request, res: Response) => {
  try {
    const { id, name, type, cost, emoji, categoryId } = req.body;

    if (!id || !name || !type || typeof cost !== 'number' || !emoji) {
      return res.status(400).json({ error: 'Missing required fields' });
    }

    // Verificar si ya existe
    const existing = await findRecordsByField<Reward>(TABLES.REWARDS, 'id', id);
    if (existing.length > 0) {
      return res.status(409).json({ error: 'Reward with this ID already exists' });
    }

    const now = new Date().toISOString();
    
    const dbRecord = toSnakeCase({
      id,
      name,
      rewardTypeId: type,
      timeSlotId: categoryId || 'premios',
      cost,
      emoji,
      createdAt: now,
      updatedAt: now
    });
    
    await createRecord(TABLES.REWARDS, dbRecord);

    res.status(201).json({ message: 'Reward created successfully' });
  } catch (error) {
    console.error('Error creating reward in database:', error);
    res.status(500).json({ error: 'Failed to create reward' });
  }
});

// PUT /api/rewards/:id - Update reward
router.put('/:id', validateParams(schemas.idParam), validateBody(schemas.rewardData), async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { name, type, cost, emoji, categoryId, haAction } = req.body;

    if (!name || !type || typeof cost !== 'number' || !emoji) {
      return res.status(400).json({ error: 'Missing required fields' });
    }

    const existing = await findRecordsByField<Reward>(TABLES.REWARDS, 'id', id);
    if (existing.length === 0) {
      return res.status(404).json({ error: 'Reward not found' });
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
      updatedAt: now
    });

    await updateRecord(TABLES.REWARDS, recordId, dbUpdate);

    res.json({ message: 'Reward updated successfully' });
  } catch (error) {
    console.error('Error updating reward in database:', error);
    res.status(500).json({ error: 'Failed to update reward' });
  }
});

// DELETE /api/rewards/:id - Delete reward
router.delete('/:id', validateParams(schemas.idParam), async (req: Request, res: Response) => {
  try {
    const { id } = req.params;

    const existing = await findRecordsByField<Reward>(TABLES.REWARDS, 'id', id);
    if (existing.length === 0) {
      return res.status(404).json({ error: 'Reward not found' });
    }

    const recordId = existing[0].id;

    await deleteRecord(TABLES.REWARDS, recordId);

    res.json({ message: 'Reward deleted successfully' });
  } catch (error) {
    console.error('Error deleting reward from database:', error);
    res.status(500).json({ error: 'Failed to delete reward' });
  }
});

// POST /api/rewards/:id/redeem - Redeem a reward
router.post('/:id/redeem', validateParams(schemas.idParam), async (req: Request, res: Response) => {
  try {
    const { id: rewardId } = req.params;

    // 1. Get reward info
    const rewardRecords = await findRecordsByField<Reward>(TABLES.REWARDS, 'id', rewardId);
    if (rewardRecords.length === 0) {
      return res.status(404).json({ error: 'Reward not found' });
    }

    const rewardFields = rewardRecords[0].fields;
    const cost = rewardFields.cost;
    const rewardName = rewardFields.name;

    // 2. Get current stats
    const statsRecords = await getAllRecords<UserStats>(TABLES.USER_STATS);
    
    if (statsRecords.length === 0) {
      return res.status(500).json({ error: 'User stats not found' });
    }

    const stats = statsRecords[0].fields;

    // 3. Calculate available coins from activity_log (source of truth)
    // Never use user_stats.total_coins — it can be stale and cause negative balances
    const availableCoins = await sumField(TABLES.ACTIVITY_LOG, 'coins_change', { child_id: DEFAULT_CHILD_ID });

    // 4. Check if user has enough coins
    if (availableCoins < cost) {
      return res.status(400).json({ 
        error: 'Not enough coins',
        required: cost,
        available: availableCoins
      });
    }

    // 5. Execute Home Assistant action if exists
    let haActionExecuted = false;
    
    if (rewardFields.ha_action) {
      try {
        const haAction = JSON.parse(rewardFields.ha_action);
        console.log(`🏠 Ejecutando acción de Home Assistant para premio ${rewardName}:`, haAction);
        haActionExecuted = await HomeAssistantService.executeAction(haAction);
        
        if (haActionExecuted) {
          console.log(`✅ Acción de Home Assistant ejecutada exitosamente`);
        } else {
          console.warn(`⚠️  Acción de Home Assistant falló, pero continuando con redención`);
        }
      } catch (error) {
        console.error('❌ Error parseando o ejecutando ha_action:', error);
        // Continuar con la redención aunque falle HA
      }
    }

    const now = getNowUTC();

    // 6. Create activity log entry for reward redemption (using mappers)
    const activityData = toSnakeCase({
      type: 'reward',
      rewardId,
      rewardName,
      coinsChange: -cost,
      timestamp: now,
      createdAt: now
    });

    await createRecord<ActivityLog>(TABLES.ACTIVITY_LOG, activityData);
    // NOTE: activity_log is the single source of truth. No write to user_stats.

    res.json({
      message: 'Reward redeemed successfully',
      data: {
        totalCoins: availableCoins - cost,
        tasksCompleted: stats.tasks_completed || 0,
        currentStreak: stats.current_streak || 0
      },
      coinsRemaining: availableCoins - cost,
      homeAssistantActionExecuted: haActionExecuted
    });
  } catch (error) {
    console.error('Error redeeming reward:', error);
    res.status(500).json({ error: 'Failed to redeem reward' });
  }
});

export default router;
