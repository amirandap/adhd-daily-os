import { Router, Request, Response } from 'express';
import {
  TABLES,
  getAllRecords,
  findRecordsByField,
  createRecord,
  updateRecord,
  deleteRecord,
  type Reward as DatabaseReward,
  type ActivityLog,
  type UserStats
} from '../services/database.js';
import type { Reward, RewardDbRecord } from '../types.js';
import { getNowUTC } from '../utils/dateUtils.js';
import { HomeAssistantService } from '../services/homeassistant.service.js';
import { validateBody, validateParams, schemas } from '../middleware/validation.js';

const router = Router();

// Convert database record to Reward interface
const convertToReward = (record: { id: string; fields: any }): Reward => {
  const fields = record.fields;
  
  // database returns arrays para campos de tipo "Link to another record"
  // Extraer el primer elemento o usar string vacío
  const getFirstOrEmpty = (value: string | string[] | undefined): string => {
    if (!value) return '';
    if (Array.isArray(value)) return value[0] || '';
    return value;
  };
  
  // Obtener database record IDs y extraer si son arrays
  const rewardTypeRecordId = getFirstOrEmpty(fields.reward_type) || getFirstOrEmpty(fields.reward_type_id);
  const timeSlotRecordId = getFirstOrEmpty(fields.time_slot) || getFirstOrEmpty(fields.time_slot_id);
  
  // Parsear Home Assistant action si existe
  let homeAssistantAction = undefined;
  if (fields.ha_action) {
    try {
      homeAssistantAction = JSON.parse(fields.ha_action);
    } catch (error) {
      console.error('Error parsing ha_action JSON:', error);
    }
  }
  
  return {
    id: record.id,
    name: fields.name,
    rewardTypeId: rewardTypeRecordId,
    timeSlotId: timeSlotRecordId,
    cost: fields.cost,
    emoji: fields.emoji,
    
    // Home Assistant action si existe
    homeAssistantAction
  };
};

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
router.get('/:id', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    
    const records = await findRecordsByField<Reward>(TABLES.REWARDS, 'reward_id', id);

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
router.post('/', async (req: Request, res: Response) => {
  try {
    const { id, name, type, cost, emoji, categoryId } = req.body;

    if (!id || !name || !type || typeof cost !== 'number' || !emoji) {
      return res.status(400).json({ error: 'Missing required fields' });
    }

    // Verificar si ya existe
    const existing = await findRecordsByField<Reward>(TABLES.REWARDS, 'reward_id', id);
    if (existing.length > 0) {
      return res.status(409).json({ error: 'Reward with this ID already exists' });
    }

    const now = new Date().toISOString();
    
    await createRecord<RewardDbRecord>(TABLES.REWARDS, {
      reward_id: id,
      name,
      reward_type_id: type,
      time_slot_id: categoryId || 'premios',
      cost,
      emoji,
      created_at: now,
      updated_at: now
    });

    res.status(201).json({ message: 'Reward created successfully' });
  } catch (error) {
    console.error('Error creating reward in database:', error);
    res.status(500).json({ error: 'Failed to create reward' });
  }
});

// PUT /api/rewards/:id - Update reward
router.put('/:id', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { name, type, cost, emoji, categoryId } = req.body;

    if (!name || !type || typeof cost !== 'number' || !emoji) {
      return res.status(400).json({ error: 'Missing required fields' });
    }

    const existing = await findRecordsByField<Reward>(TABLES.REWARDS, 'reward_id', id);
    if (existing.length === 0) {
      return res.status(404).json({ error: 'Reward not found' });
    }

    const recordId = existing[0].id;
    const now = new Date().toISOString();

    await updateRecord<RewardDbRecord>(TABLES.REWARDS, recordId, {
      name,
      reward_type_id: type,
      time_slot_id: categoryId || 'premios',
      cost,
      emoji,
      updated_at: now
    });

    res.json({ message: 'Reward updated successfully' });
  } catch (error) {
    console.error('Error updating reward in database:', error);
    res.status(500).json({ error: 'Failed to update reward' });
  }
});

// DELETE /api/rewards/:id - Delete reward
router.delete('/:id', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;

    const existing = await findRecordsByField<Reward>(TABLES.REWARDS, 'reward_id', id);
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
    const rewardRecords = await findRecordsByField<Reward>(TABLES.REWARDS, 'reward_id', rewardId);
    if (rewardRecords.length === 0) {
      return res.status(404).json({ error: 'Reward not found' });
    }

    const rewardFields = rewardRecords[0].fields;
    const cost = rewardFields.cost;
    const rewardName = rewardFields.name;
    const rewardEmoji = rewardFields.emoji;

    // 2. Get current stats
    const statsRecords = await getAllRecords<UserStats>(TABLES.USER_STATS);
    
    if (statsRecords.length === 0) {
      return res.status(500).json({ error: 'User stats not found' });
    }

    const stats = statsRecords[0].fields;
    const statsRecordId = statsRecords[0].id;

    // 3. Check if user has enough coins
    if (stats.total_coins < cost) {
      return res.status(400).json({ 
        error: 'Not enough coins',
        required: cost,
        available: stats.total_coins
      });
    }

    // 4. Execute Home Assistant action if exists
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

    // 5. Create activity log entry for reward redemption
    await createRecord<ActivityLog>(TABLES.ACTIVITY_LOG, {
      type: 'reward',
      reward_id: rewardId,
      reward_name: rewardName,
      coins_change: -cost, // Negative because coins are being spent
      timestamp: now,
      created_at: now
    });

    // 6. Update user stats (deduct coins)
    const newCoins = stats.total_coins - cost;

    await updateRecord<Partial<UserStats>>(TABLES.USER_STATS, statsRecordId, {
      total_coins: newCoins,
      last_updated: now
    });

    res.json({
      message: 'Reward redeemed successfully',
      data: {
        totalCoins: newCoins,
        tasksCompleted: stats.tasks_completed || 0,
        currentStreak: stats.current_streak || 0
      },
      coinsRemaining: newCoins,
      homeAssistantActionExecuted: haActionExecuted
    });
  } catch (error) {
    console.error('Error redeeming reward:', error);
    res.status(500).json({ error: 'Failed to redeem reward' });
  }
});

export default router;
