import { Router, Request, Response } from 'express';
import {
  getAllRewards,
  getRewardById,
  insertReward,
  updateReward,
  deleteReward,
  insertRewardRedemption,
  getUserStats,
  incrementTotalCoins
} from '../database/database.js';
import type { Reward } from '../types.js';

const router = Router();

interface RewardRow {
  id: string;
  name: string;
  // NEW: Normalized fields
  reward_type_id: string | null;
  time_slot_id: string;
  cost: number;
  emoji: string;
}

// GET /api/rewards - Get all rewards
router.get('/', async (req: Request, res: Response) => {
  try {
    const rows = await getAllRewards();

    const rewards: Reward[] = rows.map((row: RewardRow) => ({
      id: row.id,
      name: row.name,
      // NEW: Normalized fields (primary)
      rewardTypeId: row.reward_type_id || undefined,
      timeSlotId: row.time_slot_id || 'premios',
      // LEGACY: For backward compatibility
      type: row.reward_type_id || undefined,
      categoryId: row.time_slot_id || 'premios',
      
      cost: row.cost,
      emoji: row.emoji,
      
      // Campos compatibles con el frontend
      icon: row.emoji,
      description: row.reward_type_id || undefined,
      category: row.time_slot_id || 'premios'
    }));

    res.json(rewards);
  } catch (error) {
    console.error('Error fetching rewards:', error);
    res.status(500).json({ error: 'Failed to fetch rewards' });
  }
});

// GET /api/rewards/:id - Get reward by ID
router.get('/:id', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const row = await getRewardById(id);

    if (!row) {
      return res.status(404).json({ error: 'Reward not found' });
    }

    const reward: Reward = {
      id: row.id,
      name: row.name,
      // NEW: Normalized fields (primary)
      rewardTypeId: row.reward_type_id || undefined,
      timeSlotId: row.time_slot_id || 'premios',
      // LEGACY: For backward compatibility
      type: row.reward_type_id || undefined,
      categoryId: row.time_slot_id || 'premios',
      
      cost: row.cost,
      emoji: row.emoji,
      
      // Campos compatibles con el frontend
      icon: row.emoji,
      description: row.reward_type_id || undefined,
      category: row.time_slot_id || 'premios'
    };

    res.json(reward);
  } catch (error) {
    console.error('Error fetching reward:', error);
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

    await insertReward(id, name, type, cost, emoji, categoryId);
    res.status(201).json({ message: 'Reward created successfully' });
  } catch (error) {
    console.error('Error creating reward:', error);
    if ((error as { code?: string }).code === 'SQLITE_CONSTRAINT_PRIMARYKEY') {
      res.status(409).json({ error: 'Reward with this ID already exists' });
    } else {
      res.status(500).json({ error: 'Failed to create reward' });
    }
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

    // Check if reward exists first
    const existingReward = await getRewardById(id);
    if (!existingReward) {
      return res.status(404).json({ error: 'Reward not found' });
    }

    await updateReward(name, type, cost, emoji, categoryId || 'premios', id);

    res.json({ message: 'Reward updated successfully' });
  } catch (error) {
    console.error('Error updating reward:', error);
    res.status(500).json({ error: 'Failed to update reward' });
  }
});

// DELETE /api/rewards/:id - Delete reward
router.delete('/:id', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;

    // Check if reward exists first
    const existingReward = await getRewardById(id);
    if (!existingReward) {
      return res.status(404).json({ error: 'Reward not found' });
    }

    await deleteReward(id);

    res.json({ message: 'Reward deleted successfully' });
  } catch (error) {
    console.error('Error deleting reward:', error);
    res.status(500).json({ error: 'Failed to delete reward' });
  }
});

// POST /api/rewards/:id/redeem - Redeem a reward
router.post('/:id/redeem', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;

    // Check if reward exists
    const reward = await getRewardById(id);
    if (!reward) {
      return res.status(404).json({ error: 'Reward not found' });
    }

    // Check user's current coins
    const userStats = await getUserStats();
    if (!userStats) {
      return res.status(500).json({ error: 'User stats not found' });
    }

    if (userStats.total_coins < reward.cost) {
      return res.status(400).json({ 
        error: 'Insufficient coins',
        required: reward.cost,
        available: userStats.total_coins
      });
    }

    // Deduct coins from user
    await incrementTotalCoins(-reward.cost);

    // Record the redemption
    await insertRewardRedemption(reward.id, reward.name, reward.emoji, reward.cost);

    res.json({ 
      message: 'Reward redeemed successfully',
      reward: {
        id: reward.id,
        name: reward.name,
        emoji: reward.emoji,
        cost: reward.cost
      },
      coinsRemaining: userStats.total_coins - reward.cost
    });
  } catch (error) {
    console.error('Error redeeming reward:', error);
    res.status(500).json({ error: 'Failed to redeem reward' });
  }
});

export default router;