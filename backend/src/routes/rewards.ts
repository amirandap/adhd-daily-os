import { Router, Request, Response } from 'express';
import {
  TABLES,
  getAllRecords,
  findRecordsByField,
  createRecord,
  updateRecord,
  deleteRecord,
  sumField,
  pool,
  type ActivityLog,
  type ChildStats
} from '../services/database.js';
import type { Reward } from '../types.js';
import { getNowUTC } from '../utils/dateUtils.js';
import { HomeAssistantService } from '../services/homeassistant.service.js';
import { validateBody, validateParams, schemas } from '../middleware/validation.js';
import { mapFields, toSnakeCase } from '../utils/mappers.js';
import { isDuplicateKeyError } from '../utils/dbErrors.js';

const router = Router();

// In-memory cooldown map: rewardId:childId → last redeem timestamp (ms)
// Synchronous check prevents the async race where multiple concurrent requests
// all pass the DB SELECT before any of them has done the INSERT.
const redeemCooldownMap = new Map<string, number>();
const COOLDOWN_MS = 5 * 60 * 1000;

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
    const childId = req.childId!;
    const limit = Math.min(parseInt(String(req.query.limit ?? '50'), 10) || 50, 500);
    const [rows] = await pool.execute(
      `SELECT h.*, r.name AS reward_name, r.emoji AS reward_emoji
       FROM reward_price_history h
       LEFT JOIN rewards r ON r.id = h.reward_id
       WHERE h.child_id = ?
       ORDER BY h.applied_at DESC
       LIMIT ?`,
      [childId, limit]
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
    const childId = req.childId!;
    const { id } = req.params;
    const limit = Math.min(parseInt(String(req.query.limit ?? '30'), 10) || 30, 200);
    const [rows] = await pool.execute(
      `SELECT * FROM reward_price_history
       WHERE reward_id = ? AND child_id = ?
       ORDER BY applied_at DESC
       LIMIT ?`,
      [id, childId, limit]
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
    const childId = req.childId!;
    console.log('Fetching rewards from database...');
    const records = await getAllRecords<Reward>(TABLES.REWARDS, {
      sort: [
        { field: 'cost', direction: 'desc' }
      ],
      childId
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
    const childId = req.childId!;
    const { id } = req.params;

    const records = await findRecordsByField<Reward>(TABLES.REWARDS, 'id', id, true, childId);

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
    const childId = req.childId!;
    const { id, name, type, cost, emoji, categoryId, dailyRedeemLimit, weeklyRedeemLimit, globalRedeemLimit } = req.body;

    if (!id || !name || !type || typeof cost !== 'number' || !emoji) {
      return res.status(400).json({ error: 'Missing required fields' });
    }

    // Verificar si ya existe
    const existing = await findRecordsByField<Reward>(TABLES.REWARDS, 'id', id, true, childId);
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
      dailyRedeemLimit: dailyRedeemLimit ?? null,
      weeklyRedeemLimit: weeklyRedeemLimit ?? null,
      globalRedeemLimit: globalRedeemLimit ?? null,
      createdAt: now,
      updatedAt: now
    });
    
    await createRecord(TABLES.REWARDS, dbRecord, childId);

    res.status(201).json({ message: 'Reward created successfully' });
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      // id is unique table-wide, not just per-child — this id is already
      // taken by a different child/family.
      return res.status(409).json({ error: 'Reward with this ID already exists' });
    }
    console.error('Error creating reward in database:', error);
    res.status(500).json({ error: 'Failed to create reward' });
  }
});

// PUT /api/rewards/:id - Update reward
router.put('/:id', validateParams(schemas.idParam), validateBody(schemas.rewardData), async (req: Request, res: Response) => {
  try {
    const childId = req.childId!;
    const { id } = req.params;
    const { name, type, cost, emoji, categoryId, haAction, dailyRedeemLimit, weeklyRedeemLimit, globalRedeemLimit } = req.body;

    if (!name || !type || typeof cost !== 'number' || !emoji) {
      return res.status(400).json({ error: 'Missing required fields' });
    }

    const existing = await findRecordsByField<Reward>(TABLES.REWARDS, 'id', id, true, childId);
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
      ...(dailyRedeemLimit !== undefined && { dailyRedeemLimit }),
      ...(weeklyRedeemLimit !== undefined && { weeklyRedeemLimit }),
      ...(globalRedeemLimit !== undefined && { globalRedeemLimit }),
      updatedAt: now
    });

    await updateRecord(TABLES.REWARDS, recordId, dbUpdate, false, childId);

    res.json({ message: 'Reward updated successfully' });
  } catch (error) {
    console.error('Error updating reward in database:', error);
    res.status(500).json({ error: 'Failed to update reward' });
  }
});

// DELETE /api/rewards/:id - Delete reward
router.delete('/:id', validateParams(schemas.idParam), async (req: Request, res: Response) => {
  try {
    const childId = req.childId!;
    const { id } = req.params;

    const existing = await findRecordsByField<Reward>(TABLES.REWARDS, 'id', id, true, childId);
    if (existing.length === 0) {
      return res.status(404).json({ error: 'Reward not found' });
    }

    const recordId = existing[0].id;

    await deleteRecord(TABLES.REWARDS, recordId, childId);

    res.json({ message: 'Reward deleted successfully' });
  } catch (error) {
    console.error('Error deleting reward from database:', error);
    res.status(500).json({ error: 'Failed to delete reward' });
  }
});

// POST /api/rewards/:id/redeem - Redeem a reward
router.post('/:id/redeem', validateParams(schemas.idParam), async (req: Request, res: Response) => {
  try {
    const childId = req.childId!;
    const { id: rewardId } = req.params;

    // 1. Get reward info
    const rewardRecords = await findRecordsByField<Reward>(TABLES.REWARDS, 'id', rewardId, true, childId);
    if (rewardRecords.length === 0) {
      return res.status(404).json({ error: 'Reward not found' });
    }

    const rewardFields = rewardRecords[0].fields;
    const cost = rewardFields.cost;
    const rewardName = rewardFields.name;

    // 2. Check redeem limits before deducting coins
    // Query raw DB fields (snake_case) since the mapper may not include new columns yet
    const [rawReward] = await pool.execute(
      `SELECT daily_redeem_limit, weekly_redeem_limit, global_redeem_limit FROM rewards WHERE id = ? AND child_id = ?`,
      [rewardId, childId]
    ) as any[];
    const rawFields = (rawReward as any[])[0] ?? {};
    const dailyLimit: number | null = rawFields.daily_redeem_limit ?? null;
    const weeklyLimit: number | null = rawFields.weekly_redeem_limit ?? null;
    const globalLimit: number | null = rawFields.global_redeem_limit ?? null;

    if (dailyLimit !== null) {
      const [dailyRows] = await pool.execute(
        `SELECT COUNT(*) AS cnt FROM activity_log
         WHERE reward_id = ? AND child_id = ? AND type = 'reward'
           AND coins_change < 0
           AND DATE(timestamp) = CURDATE()`,
        [rewardId, childId]
      ) as any[];
      const dailyCount = Number((dailyRows as any[])[0]?.cnt ?? 0);
      if (dailyCount >= dailyLimit) {
        return res.status(429).json({
          error: 'daily_limit_reached',
          message: `Ya canjeaste este premio ${dailyLimit} vez hoy. ¡Inténtalo mañana!`,
          dailyLimit,
          dailyCount
        });
      }
    }

    if (weeklyLimit !== null) {
      const [weeklyRows] = await pool.execute(
        `SELECT COUNT(*) AS cnt FROM activity_log
         WHERE reward_id = ? AND child_id = ? AND type = 'reward'
           AND coins_change < 0
           AND timestamp >= DATE_SUB(CURDATE(), INTERVAL 6 DAY)`,
        [rewardId, childId]
      ) as any[];
      const weeklyCount = Number((weeklyRows as any[])[0]?.cnt ?? 0);
      if (weeklyCount >= weeklyLimit) {
        return res.status(429).json({
          error: 'weekly_limit_reached',
          message: `Ya canjeaste este premio ${weeklyLimit} veces esta semana.`,
          weeklyLimit,
          weeklyCount
        });
      }
    }

    if (globalLimit !== null) {
      const [globalRows] = await pool.execute(
        `SELECT COUNT(*) AS cnt FROM activity_log
         WHERE reward_id = ? AND child_id = ? AND type = 'reward'
           AND coins_change < 0`,
        [rewardId, childId]
      ) as any[];
      const globalCount = Number((globalRows as any[])[0]?.cnt ?? 0);
      if (globalCount >= globalLimit) {
        return res.status(429).json({
          error: 'global_limit_reached',
          message: `Este premio ya se canjeó el máximo de veces permitidas.`,
          globalLimit,
          globalCount
        });
      }
    }

    // 2b. Anti-double-tap cooldown: same reward can't be redeemed within 5 minutes.
    // First check is synchronous (in-memory Map) to catch concurrent requests that
    // arrive before any of them has written to the DB. DB check is the persistent
    // fallback for server restarts.
    const cooldownKey = `${rewardId}:${childId}`;
    const lastRedeemMs = redeemCooldownMap.get(cooldownKey) ?? 0;
    if (Date.now() - lastRedeemMs < COOLDOWN_MS) {
      return res.status(429).json({
        error: 'cooldown_active',
        message: '¡Ya canjeaste este premio hace menos de 5 minutos! Espera un poco antes de volver a canjear.',
        cooldownMinutes: 5
      });
    }
    // Mark immediately (before any await) so concurrent requests see it
    redeemCooldownMap.set(cooldownKey, Date.now());

    const [cooldownRows] = await pool.execute(
      `SELECT COUNT(*) AS cnt FROM activity_log
       WHERE reward_id = ? AND child_id = ? AND type = 'reward' AND action = 'redeem'
         AND timestamp > NOW() - INTERVAL 5 MINUTE`,
      [rewardId, childId]
    ) as any[];
    const recentRedeems = Number((cooldownRows as any[])[0]?.cnt ?? 0);
    if (recentRedeems > 0) {
      // DB confirms cooldown active (e.g. after server restart); reset map entry
      redeemCooldownMap.set(cooldownKey, Date.now());
      return res.status(429).json({
        error: 'cooldown_active',
        message: '¡Ya canjeaste este premio hace menos de 5 minutos! Espera un poco antes de volver a canjear.',
        cooldownMinutes: 5
      });
    }

    // 3. Get current stats (per-child, multi-tenant)
    const statsRecords = await getAllRecords<ChildStats>(TABLES.CHILD_STATS, { childId });
    const stats = statsRecords[0]?.fields ?? { tasks_completed: 0, current_streak: 0 };

    // 4. Calculate available coins from activity_log (source of truth)
    const availableCoins = await sumField(TABLES.ACTIVITY_LOG, 'coins_change', { child_id: childId });

    // 5. Check if user has enough coins
    if (availableCoins < cost) {
      return res.status(400).json({ 
        error: 'Not enough coins',
        required: cost,
        available: availableCoins
      });
    }

    // 6. Execute Home Assistant action if exists.
    // Always try server-side first; browser fallback is only for failed executions.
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
      }
    }

    const now = getNowUTC();

    // 7. Create activity log entry for reward redemption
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

    // ── Immediate price spike: ×1.5 on every redeem (anti-binge) ─────────────
    // Price is updated right now so the next redeem in the same session already
    // costs more. The nightly cron does the reverse (÷1.5) if unused that day.
    try {
      const REDEEM_MULTIPLIER = 1.5;
      const MAX_MULTIPLIER    = 3.0;   // cap at 3× base_cost

      const [priceRows] = await pool.execute(
        `SELECT cost, base_cost FROM rewards WHERE id = ? AND child_id = ?`,
        [rewardId, childId]
      ) as any[];
      const pr = (priceRows as any[])[0];

      if (pr && Number(pr.base_cost) > 0) {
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
      console.warn(`[RewardPricing] Could not apply spike for ${rewardId}:`, priceErr);
    }
    // ─────────────────────────────────────────────────────────────────────────

    res.json({
      message: 'Reward redeemed successfully',
      data: {
        totalCoins: availableCoins - cost,
        tasksCompleted: stats.tasks_completed || 0,
        currentStreak: stats.current_streak || 0
      },
      coinsRemaining: availableCoins - cost,
      homeAssistantActionExecuted: haActionExecuted,
      homeAssistantDeferredToBrowser: !!rewardFields.ha_action && !haActionExecuted
    });
  } catch (error) {
    console.error('Error redeeming reward:', error);
    res.status(500).json({ error: 'Failed to redeem reward' });
  }
});

export default router;
