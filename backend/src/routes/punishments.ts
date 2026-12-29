import { Router, Request, Response } from 'express';
import type { RowDataPacket, ResultSetHeader } from 'mysql2';
import { pool } from '../services/database.js';
import { validateBody, validateParams, schemas } from '../middleware/validation.js';
import { isDuplicateKeyError } from '../utils/dbErrors.js';
import { withChildLock, getBalance, toSqlUtc } from '../services/childBalance.js';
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

/** Fila de `punishments` (multi-tenant: siempre se filtra por `child_id`). */
interface PunishmentRow extends RowDataPacket {
  id: string;
  child_id: number;
  name: string;
  emoji: string | null;
  cost: number;
  description: string | null;
  active: number | null;
  display_order: number | null;
  created_at: Date | string | null;
  updated_at: Date | string | null;
}

const PUNISHMENT_COLUMNS =
  'id, child_id, name, emoji, cost, description, active, display_order, created_at, updated_at';

function convertToPunishment(f: PunishmentRow): Punishment {
  return {
    id: f.id,
    name: f.name,
    emoji: f.emoji || '⚠️',
    cost: f.cost,
    description: f.description ?? undefined,
    active: f.active !== undefined && f.active !== null ? Boolean(f.active) : true,
    displayOrder: f.display_order ?? 0,
    childId: f.child_id,
    createdAt: f.created_at ? new Date(f.created_at).toISOString() : undefined,
    // Date: Express la serializa como ISO (mismo JSON que antes).
    updatedAt: f.updated_at as string | undefined,
  };
}

async function findPunishment(id: string, childId: number): Promise<PunishmentRow | undefined> {
  const [rows] = await pool.execute<PunishmentRow[]>(
    `SELECT ${PUNISHMENT_COLUMNS} FROM punishments WHERE id = ? AND child_id = ?`,
    [id, childId]
  );
  return rows[0];
}

// GET /api/punishments — list all punishments for the child
router.get('/', async (req: Request, res: Response) => {
  try {
    const childId = req.childId!;
    const [rows] = await pool.execute<PunishmentRow[]>(
      `SELECT ${PUNISHMENT_COLUMNS} FROM punishments WHERE child_id = ? ORDER BY display_order ASC`,
      [childId]
    );
    res.json(rows.map(convertToPunishment));
  } catch (err) {
    internalError(res, 'Error fetching punishments', err);
  }
});

// GET /api/punishments/:id
router.get('/:id', validateParams(schemas.idParam), async (req: Request, res: Response) => {
  try {
    const childId = req.childId!;
    const rec = await findPunishment((req.params.id as string), childId);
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
    const now = toSqlUtc(new Date());
    const punId = id || `punishment-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

    // Scoped to this child — was checking against DEFAULT_CHILD_ID's records
    // regardless of who's actually calling.
    const existing = await findPunishment(punId, childId);
    if (existing) {
      return apiError(res, 409, ERROR_CODES.PUNISHMENT_ALREADY_EXISTS, 'Ya existe un castigo con ese identificador.', { field: 'id' });
    }

    await pool.execute(
      `INSERT INTO punishments
         (id, child_id, name, emoji, cost, description, active, display_order, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [punId, childId, name, emoji || '⚠️', cost, description || null, active !== false, displayOrder ?? 0, now, now]
    );
    const created = (await findPunishment(punId, childId)) as PunishmentRow;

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
    const { id } = req.params as Record<string, string>;
    const { name, emoji, cost, description, active, displayOrder } = req.body;

    const rec = await findPunishment(id, childId);
    if (!rec) return apiError(res, 404, ERROR_CODES.PUNISHMENT_NOT_FOUND, 'Ese castigo no existe.');

    await pool.execute(
      `UPDATE punishments
          SET name = ?, emoji = ?, cost = ?, description = ?, active = ?, display_order = ?, updated_at = ?
        WHERE id = ? AND child_id = ?`,
      [name, emoji || '⚠️', cost, description || null, active !== false, displayOrder ?? 0, toSqlUtc(new Date()), id, childId]
    );
    const updated = (await findPunishment(id, childId)) as PunishmentRow;

    res.json(convertToPunishment(updated));
  } catch (err) {
    internalError(res, 'Error updating punishment', err);
  }
});

// DELETE /api/punishments/:id
router.delete('/:id', validateParams(schemas.idParam), async (req: Request, res: Response) => {
  try {
    const childId = req.childId!;
    const { id } = req.params as Record<string, string>;
    const [result] = await pool.execute<ResultSetHeader>(
      'DELETE FROM punishments WHERE id = ? AND child_id = ?',
      [id, childId]
    );
    if (result.affectedRows === 0) return apiError(res, 404, ERROR_CODES.PUNISHMENT_NOT_FOUND, 'Ese castigo no existe.');
    res.status(204).end();
  } catch (err) {
    internalError(res, 'Error deleting punishment', err);
  }
});

// POST /api/punishments/:id/apply — apply a punishment (deducts coins)
router.post('/:id/apply', strictLimiter, validateParams(schemas.idParam), async (req: Request, res: Response) => {
  try {
    const childId = req.childId!;
    const { id: punishmentId } = req.params as Record<string, string>;

    const rec = await findPunishment(punishmentId, childId);
    if (!rec) return apiError(res, 404, ERROR_CODES.PUNISHMENT_NOT_FOUND, 'Ese castigo no existe.');

    const { name: punishmentName, cost } = rec;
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

    res.json({
      coinsSpent: cost,
      coinsRemaining: outcome.availableCoins - cost,
    });
  } catch (err) {
    internalError(res, 'Error applying punishment', err);
  }
});

export default router;
