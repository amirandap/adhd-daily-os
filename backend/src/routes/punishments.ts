import { Router, Request, Response } from 'express';
import {
  TABLES,
  getAllRecords,
  findRecordsByField,
  createRecord,
  updateRecord,
  deleteRecord,
} from '../services/database.js';
import { getNowUTC } from '../utils/dateUtils.js';
import { validateBody, validateParams, schemas } from '../middleware/validation.js';
import { toSnakeCase } from '../utils/mappers.js';
import { isDuplicateKeyError } from '../utils/dbErrors.js';
import { withChildLock, getBalance, toSqlUtc } from '../services/childBalance.js';
import { invalidateTableCache } from '../utils/cache.js';
import { strictLimiter } from '../middleware/rateLimiters.js';
import { ERROR_CODES, apiError, internalError } from '../errors.js';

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
    internalError(res, 'Error fetching punishments', err);
  }
});

// GET /api/punishments/:id
router.get('/:id', validateParams(schemas.idParam), async (req: Request, res: Response) => {
  try {
    const childId = req.childId!;
    const records = await findRecordsByField<any>(TABLES.PUNISHMENTS, 'id', req.params.id, true, childId);
    const rec = records[0];
    if (!rec) return apiError(res, 404, ERROR_CODES.PUNISHMENT_NOT_FOUND, 'Ese castigo no existe.');
    res.json(convertToPunishment(rec));
  } catch (err) {
    internalError(res, 'Error fetching punishment', err);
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
    if (existing.length > 0) {
      return apiError(res, 409, ERROR_CODES.PUNISHMENT_ALREADY_EXISTS, 'Ya existe un castigo con ese identificador.', { field: 'id' });
    }

    const created = await createRecord<any>(TABLES.PUNISHMENTS, toSnakeCase({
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

    res.status(201).json(convertToPunishment(created));
  } catch (err) {
    if (isDuplicateKeyError(err)) {
      // id is unique table-wide, not just per-child — this id is already
      // taken by a different child/family.
      return apiError(res, 409, ERROR_CODES.PUNISHMENT_ALREADY_EXISTS, 'Ya existe un castigo con ese identificador.', { field: 'id' });
    }
    internalError(res, 'Error creating punishment', err);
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
    if (!rec) return apiError(res, 404, ERROR_CODES.PUNISHMENT_NOT_FOUND, 'Ese castigo no existe.');

    const updated = await updateRecord<any>(TABLES.PUNISHMENTS, rec.id, toSnakeCase({
      name,
      emoji: emoji || '⚠️',
      cost,
      description: description || null,
      active: active !== false,
      displayOrder: displayOrder ?? 0,
      updatedAt: getNowUTC(),
    }), false, childId);

    res.json(convertToPunishment(updated));
  } catch (err) {
    internalError(res, 'Error updating punishment', err);
  }
});

// DELETE /api/punishments/:id
router.delete('/:id', validateParams(schemas.idParam), async (req: Request, res: Response) => {
  try {
    const childId = req.childId!;
    const { id } = req.params;
    const records = await findRecordsByField<any>(TABLES.PUNISHMENTS, 'id', id, true, childId);
    const rec = records[0];
    if (!rec) return apiError(res, 404, ERROR_CODES.PUNISHMENT_NOT_FOUND, 'Ese castigo no existe.');
    await deleteRecord(TABLES.PUNISHMENTS, rec.id, childId);
    res.status(204).end();
  } catch (err) {
    internalError(res, 'Error deleting punishment', err);
  }
});

// POST /api/punishments/:id/apply — apply a punishment (deducts coins)
router.post('/:id/apply', strictLimiter, validateParams(schemas.idParam), async (req: Request, res: Response) => {
  try {
    const childId = req.childId!;
    const { id: punishmentId } = req.params;

    const records = await findRecordsByField<any>(TABLES.PUNISHMENTS, 'id', punishmentId, true, childId);
    const rec = records[0];
    if (!rec) return apiError(res, 404, ERROR_CODES.PUNISHMENT_NOT_FOUND, 'Ese castigo no existe.');

    const { name: punishmentName, cost } = rec.fields;
    const now = toSqlUtc(new Date());

    // Chequeo de saldo + débito bajo el lock por niño (el mismo de canjes,
    // ruleta y tareas): sin él, un castigo y un canje podían pasar ambos con el
    // mismo saldo y dejarlo en negativo.
    const outcome = await withChildLock(childId, async connection => {
      const availableCoins = await getBalance(connection, childId);
      if (availableCoins < cost) return { ok: false as const, availableCoins };
      await connection.execute(
        `INSERT INTO activity_log
           (child_id, type, action, punishment_id, punishment_name, coins_change, timestamp, created_at)
         VALUES (?, 'punishment', 'apply', ?, ?, ?, ?, ?)`,
        [childId, punishmentId, punishmentName, -cost, now, now]
      );
      return { ok: true as const, availableCoins };
    });

    if (!outcome.ok) {
      return apiError(
        res, 400, ERROR_CODES.NOT_ENOUGH_COINS,
        `Faltan ${cost - outcome.availableCoins} monedas para aplicar este castigo.`,
        { required: cost, available: outcome.availableCoins }
      );
    }
    invalidateTableCache(TABLES.ACTIVITY_LOG);

    res.json({
      coinsSpent: cost,
      coinsRemaining: outcome.availableCoins - cost,
    });
  } catch (err) {
    internalError(res, 'Error applying punishment', err);
  }
});

export default router;
