import { Router, Request, Response } from 'express';
import {
  TABLES,
  getAllRecords,
  findRecordsByField,
  createRecord,
  updateRecord,
  deleteRecord,
  type AirtableReward
} from '../services/airtable.js';
import type { Reward } from '../types.js';

const router = Router();

// Convert Airtable record to Reward interface
const convertToReward = (record: { id: string; fields: AirtableReward }): Reward => {
  const fields = record.fields;
  
  // Airtable retorna arrays para campos de tipo "Link to another record"
  // Extraer el primer elemento o usar string vacío
  const getFirstOrEmpty = (value: string | string[] | undefined): string => {
    if (!value) return '';
    if (Array.isArray(value)) return value[0] || '';
    return value;
  };
  
  // Obtener record IDs de Airtable y extraer si son arrays
  const rewardTypeRecordId = getFirstOrEmpty(fields.reward_type) || getFirstOrEmpty(fields.reward_type_id);
  const timeSlotRecordId = getFirstOrEmpty(fields.time_slot) || getFirstOrEmpty(fields.time_slot_id);
  
  return {
    id: fields.reward_id,
    name: fields.name,
    type: rewardTypeRecordId,
    cost: fields.cost,
    emoji: fields.emoji,
    categoryId: timeSlotRecordId,
    
    // Campos compatibles con frontend
    icon: fields.emoji,
    category: timeSlotRecordId,
    
    // Agregar timeSlotId para ShopModalKid
    timeSlotId: timeSlotRecordId
  };
};

// GET /api/rewards - Get all rewards
router.get('/', async (req: Request, res: Response) => {
  try {
    console.log('Fetching rewards from Airtable...');
    const records = await getAllRecords<AirtableReward>(TABLES.REWARDS, {
      sort: [
        { field: 'cost', direction: 'asc' }
      ]
    });

    const rewards: Reward[] = records.map(convertToReward);

    console.log('Mapped rewards:', rewards.length);
    res.json(rewards);
  } catch (error) {
    console.error('Error fetching rewards from Airtable:', error);
    res.status(500).json({ error: 'Failed to fetch rewards' });
  }
});

// GET /api/rewards/:id - Get reward by ID
router.get('/:id', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    
    const records = await findRecordsByField<AirtableReward>(TABLES.REWARDS, 'reward_id', id);

    if (records.length === 0) {
      return res.status(404).json({ error: 'Reward not found' });
    }

    const reward: Reward = convertToReward(records[0]);

    res.json(reward);
  } catch (error) {
    console.error('Error fetching reward from Airtable:', error);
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
    const existing = await findRecordsByField<AirtableReward>(TABLES.REWARDS, 'reward_id', id);
    if (existing.length > 0) {
      return res.status(409).json({ error: 'Reward with this ID already exists' });
    }

    const now = new Date().toISOString();
    
    await createRecord<AirtableReward>(TABLES.REWARDS, {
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
    console.error('Error creating reward in Airtable:', error);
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

    const existing = await findRecordsByField<AirtableReward>(TABLES.REWARDS, 'reward_id', id);
    if (existing.length === 0) {
      return res.status(404).json({ error: 'Reward not found' });
    }

    const recordId = existing[0].id;
    const now = new Date().toISOString();

    await updateRecord<AirtableReward>(TABLES.REWARDS, recordId, {
      name,
      reward_type_id: type,
      time_slot_id: categoryId || 'premios',
      cost,
      emoji,
      updated_at: now
    });

    res.json({ message: 'Reward updated successfully' });
  } catch (error) {
    console.error('Error updating reward in Airtable:', error);
    res.status(500).json({ error: 'Failed to update reward' });
  }
});

// DELETE /api/rewards/:id - Delete reward
router.delete('/:id', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;

    const existing = await findRecordsByField<AirtableReward>(TABLES.REWARDS, 'reward_id', id);
    if (existing.length === 0) {
      return res.status(404).json({ error: 'Reward not found' });
    }

    const recordId = existing[0].id;

    await deleteRecord(TABLES.REWARDS, recordId);

    res.json({ message: 'Reward deleted successfully' });
  } catch (error) {
    console.error('Error deleting reward from Airtable:', error);
    res.status(500).json({ error: 'Failed to delete reward' });
  }
});

export default router;
