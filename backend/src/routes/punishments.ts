import { Router, Request, Response } from 'express';
import {
  TABLES,
  getAllRecords,
  findRecordsByField,
  createRecord,
  updateRecord,
  deleteRecord,
  sumField,
  type ActivityLog,
} from '../services/database.js';
import { getNowUTC } from '../utils/dateUtils.js';
import { validateBody, validateParams, schemas } from '../middleware/validation.js';
import { toSnakeCase } from '../utils/mappers.js';
import { isDuplicateKeyError } from '../utils/dbErrors.js';

const router = Router();

interface Punishment {
  id: string;
  name: string;
  emoji: string;
  cost: number;
  description?: string;
  active?: boolean;
  displayOrder?: number;
  childId?: number;
  createdAt?: string;
  updatedAt?: string;
}

function convertToPunishment(record: { id: string; fields: any }): Punishment {
  const f = record.fields;
  return {
    id: record.id,
    name: f.name,
    emoji: f.emoji || '⚠️',
    cost: f.cost,
    description: f.description,
    active: f.active !== undefined ? Boolean(f.active) : true,
    displayOrder: f.display_order ?? 0,
    childId: f.child_id,
    createdAt: f.created_at,
    updatedAt: f.updated_at,
  };
}

// GET /api/punishments — list all punishments for the child
router.get('/', async (req: Request, res: Response) => {
  try {
    const childId = req.childId!;
    const records = await getAllRecords<any>(TABLES.PUNISHMENTS, {
      sort: [{ field: 'display_order', direction: 'asc' }],
      childId,
    });
    res.json(records.map(convertToPunishment));
  } catch (err) {
    console.error('Error fetching punishments:', err);
    res.status(500).json({ error: 'Failed to fetch punishments' });
  }
});

// GET /api/punishments/:id
router.get('/:id', validateParams(schemas.idParam), async (req: Request, res: Response) => {
  try {
    const childId = req.childId!;
    const records = await findRecordsByField<any>(TABLES.PUNISHMENTS, 'id', req.params.id, true, childId);
    const rec = records[0];
    if (!rec) return res.status(404).json({ error: 'Punishment not found' });
    res.json(convertToPunishment(rec));
  } catch (err) {
    console.error('Error fetching punishment:', err);
    res.status(500).json({ error: 'Failed to fetch punishment' });
  }
});

// POST /api/punishments — create
router.post('/', validateBody(schemas.punishmentData), async (req: Request, res: Response) => {
  try {
    const childId = req.childId!;
    const { id, name, emoji, cost, description, active, displayOrder } = req.body;
    const now = getNowUTC();
    const punId = id || `punishment-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

    // Scoped to this child — was checking against DEFAULT_CHILD_ID's records
    // regardless of who's actually calling.
    const existing = await findRecordsByField<any>(TABLES.PUNISHMENTS, 'id', punId, true, childId);
    if (existing.length > 0) return res.status(409).json({ error: 'Punishment with this ID already exists' });

    await createRecord(TABLES.PUNISHMENTS, toSnakeCase({
      id: punId,
      name,
      emoji: emoji || '⚠️',
      cost,
      description: description || null,
      active: active !== false,
      displayOrder: displayOrder ?? 0,
      createdAt: now,
      updatedAt: now,
    }), childId);

    res.status(201).json({ message: 'Punishment created successfully' });
  } catch (err) {
    if (isDuplicateKeyError(err)) {
      // id is unique table-wide, not just per-child — this id is already
      // taken by a different child/family.
      return res.status(409).json({ error: 'Punishment with this ID already exists' });
    }
    console.error('Error creating punishment:', err);
    res.status(500).json({ error: 'Failed to create punishment' });
  }
});

// PUT /api/punishments/:id — update
router.put('/:id', validateParams(schemas.idParam), validateBody(schemas.punishmentData), async (req: Request, res: Response) => {
  try {
    const childId = req.childId!;
    const { id } = req.params;
    const { name, emoji, cost, description, active, displayOrder } = req.body;

    const records = await findRecordsByField<any>(TABLES.PUNISHMENTS, 'id', id, true, childId);
    const rec = records[0];
    if (!rec) return res.status(404).json({ error: 'Punishment not found' });

    await updateRecord(TABLES.PUNISHMENTS, rec.id, toSnakeCase({
      name,
      emoji: emoji || '⚠️',
      cost,
      description: description || null,
      active: active !== false,
      displayOrder: displayOrder ?? 0,
      updatedAt: getNowUTC(),
    }), false, childId);

    res.json({ message: 'Punishment updated successfully' });
  } catch (err) {
    console.error('Error updating punishment:', err);
    res.status(500).json({ error: 'Failed to update punishment' });
  }
});

// DELETE /api/punishments/:id
router.delete('/:id', validateParams(schemas.idParam), async (req: Request, res: Response) => {
  try {
    const childId = req.childId!;
    const { id } = req.params;
    const records = await findRecordsByField<any>(TABLES.PUNISHMENTS, 'id', id, true, childId);
    const rec = records[0];
    if (!rec) return res.status(404).json({ error: 'Punishment not found' });
    await deleteRecord(TABLES.PUNISHMENTS, rec.id, childId);
    res.json({ message: 'Punishment deleted successfully' });
  } catch (err) {
    console.error('Error deleting punishment:', err);
    res.status(500).json({ error: 'Failed to delete punishment' });
  }
});

// POST /api/punishments/:id/apply — apply a punishment (deducts coins)
router.post('/:id/apply', validateParams(schemas.idParam), async (req: Request, res: Response) => {
  try {
    const childId = req.childId!;
    const { id: punishmentId } = req.params;

    const records = await findRecordsByField<any>(TABLES.PUNISHMENTS, 'id', punishmentId, true, childId);
    const rec = records[0];
    if (!rec) return res.status(404).json({ error: 'Punishment not found' });

    const { name: punishmentName, cost } = rec.fields;
    const now = getNowUTC();

    const availableCoins = await sumField(TABLES.ACTIVITY_LOG, 'coins_change', { child_id: childId });

    const activityData = toSnakeCase({
      type: 'punishment',
      action: 'apply',
      punishmentId,
      punishmentName,
      coinsChange: -cost,
      timestamp: now,
      createdAt: now,
    });

    await createRecord<ActivityLog>(TABLES.ACTIVITY_LOG, activityData, childId);

    res.json({
      message: 'Punishment applied successfully',
      coinsDeducted: cost,
      coinsRemaining: availableCoins - cost,
    });
  } catch (err) {
    console.error('Error applying punishment:', err);
    res.status(500).json({ error: 'Failed to apply punishment' });
  }
});

export default router;
