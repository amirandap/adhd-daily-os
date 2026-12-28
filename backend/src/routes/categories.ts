import { Router, Request, Response } from 'express';
import type { RowDataPacket, ResultSetHeader } from 'mysql2';
import { pool } from '../services/database.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { buildUpdateSet } from '../utils/sqlUpdateBuilder.js';
import { requireChild } from '../middleware/auth.js';
import { validateParams, schemas } from '../middleware/validation.js';
import { ERROR_CODES, apiError } from '../errors.js';

const router = Router();

const VALID_CATEGORY_TYPES = ['skill', 'task_type', 'reward_type', 'time_slot'];

/** Fila de `categories` (tabla global, sin `child_id`). */
interface CategoryRow extends RowDataPacket {
  id: string;
  name: string;
  emoji: string;
  type: string;
  applicable_to: string;
  order_index: number | null;
  metadata: string | null;
}

export interface CategoryDTO {
  id: string;
  name: string;
  emoji: string;
  type: string;
  applicableTo: string;
  orderIndex: number;
  metadata: unknown;
}

const CATEGORY_COLUMNS = 'id, name, emoji, type, applicable_to, order_index, metadata';

function toCategoryDTO(r: CategoryRow): CategoryDTO {
  return {
    id: r.id,
    name: r.name,
    emoji: r.emoji,
    type: r.type,
    applicableTo: r.applicable_to,
    orderIndex: r.order_index as number,
    metadata: r.metadata ? JSON.parse(r.metadata) : undefined
  };
}

async function findCategoryById(id: string): Promise<CategoryRow | undefined> {
  const [rows] = await pool.execute<CategoryRow[]>(
    `SELECT ${CATEGORY_COLUMNS} FROM categories WHERE id = ?`,
    [id]
  );
  return rows[0];
}

/**
 * Fetches categories from the unified `categories` table, optionally
 * filtered by `type` and/or `applicableTo`.
 *
 * This is the single source of truth for reading `categories` — it backs
 * GET /api/categories (with optional ?type= / ?applicable_to= query params)
 * and is reused by the thin reward-categories.ts (type='time_slot') and
 * task-categories.ts (applicableTo='tasks') routers, which used to
 * duplicate this query-building logic with their own hand-rolled
 * filterByFormula strings against the same table.
 */
export async function fetchCategories(
  filter: { type?: string; applicableTo?: string } = {}
): Promise<CategoryDTO[]> {
  // Tabla global (sin child_id): el filtro por `type` va como parámetro enlazado.
  const [rows] = filter.type
    ? await pool.execute<CategoryRow[]>(
        `SELECT ${CATEGORY_COLUMNS} FROM categories WHERE type = ? ORDER BY type ASC, order_index ASC`,
        [filter.type]
      )
    : await pool.execute<CategoryRow[]>(
        `SELECT ${CATEGORY_COLUMNS} FROM categories ORDER BY type ASC, order_index ASC`
      );

  let categories: CategoryDTO[] = rows.map(toCategoryDTO);

  if (filter.applicableTo) {
    categories = categories.filter(
      c => c.applicableTo === filter.applicableTo || c.applicableTo === 'both'
    );
  }

  // Unfiltered reads are already sorted (type, order_index) at the DB level.
  // Filtered reads (by type and/or applicableTo) are re-sorted by
  // orderIndex only, matching the previous behavior of /type/:type,
  // reward-categories and task-categories.
  if (filter.type || filter.applicableTo) {
    categories.sort((a, b) => (a.orderIndex || 0) - (b.orderIndex || 0));
  }

  return categories;
}

// GET /api/categories - Get all categories
// Optional query params: ?type=skill|task_type|reward_type|time_slot
//                         ?applicable_to=tasks|rewards (matches 'both' too)
router.get('/', asyncHandler(async (req: Request, res: Response) => {
  const { type, applicable_to: applicableTo } = req.query as { type?: string; applicable_to?: string };

  if (type && !VALID_CATEGORY_TYPES.includes(type)) {
    apiError(res, 400, ERROR_CODES.INVALID_CATEGORY_TYPE, 'Ese tipo de categoría no es válido.', { field: 'type', allowed: VALID_CATEGORY_TYPES });
    return;
  }

  const categories = await fetchCategories({ type, applicableTo });
  res.json(categories);
}));

// GET /api/categories/type/:type - Get categories by type
router.get('/type/:type', asyncHandler(async (req: Request, res: Response) => {
  const { type } = req.params as Record<string, string>;

  if (!VALID_CATEGORY_TYPES.includes(type)) {
    apiError(res, 400, ERROR_CODES.INVALID_CATEGORY_TYPE, 'Ese tipo de categoría no es válido.', { field: 'type', allowed: VALID_CATEGORY_TYPES });
    return;
  }

  const categories = await fetchCategories({ type });
  res.json(categories);
}));

// GET /api/categories/:id - Get category by ID
router.get('/:id', validateParams(schemas.idParam), asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.params as Record<string, string>;
  const row = await findCategoryById(id);

  if (!row) {
    apiError(res, 404, ERROR_CODES.CATEGORY_NOT_FOUND, 'Esa categoría no existe.');
    return;
  }

  const category = toCategoryDTO(row);

  res.json(category);
}));

// POST /api/categories - Create new category
// requireChild: categories are a shared taxonomy (no organization_id column
// of their own), but writes still require a resolved identity — otherwise
// anyone holding the shared API key, unauthenticated as any specific
// family, could create/edit/delete categories that other families' tasks
// and rewards reference.
router.post('/', requireChild, asyncHandler(async (req: Request, res: Response) => {
  const { id, name, emoji, type, applicableTo, orderIndex, metadata } = req.body;

  const missing = ['id', 'name', 'emoji', 'type', 'applicableTo'].find(f => !req.body[f]);
  if (missing) {
    apiError(res, 400, ERROR_CODES.MISSING_REQUIRED_FIELDS, 'Faltan datos obligatorios de la categoría.', { field: missing });
    return;
  }

  if (!VALID_CATEGORY_TYPES.includes(type)) {
    apiError(res, 400, ERROR_CODES.INVALID_CATEGORY_TYPE, 'Ese tipo de categoría no es válido.', { field: 'type', allowed: VALID_CATEGORY_TYPES });
    return;
  }

  await pool.execute(
    `INSERT INTO categories (id, name, emoji, type, applicable_to, order_index, metadata)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      name,
      emoji,
      type,
      applicableTo,
      orderIndex || 0,
      // mysql2 rechaza `undefined`: sin metadata va NULL
      metadata ? JSON.stringify(metadata) : null
    ]
  );

  const created = await findCategoryById(id);
  const category = toCategoryDTO(created as CategoryRow);

  res.status(201).json(category);
}));

// PATCH /api/categories/:id - Update category (partial update; was PUT — only
// whatever fields are present in the body get updated, which is PATCH
// semantics, not full-resource-replacement PUT semantics)
router.patch('/:id', validateParams(schemas.idParam), requireChild, asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.params as Record<string, string>;

  const existing = await findCategoryById(id);

  if (!existing) {
    apiError(res, 404, ERROR_CODES.CATEGORY_NOT_FOUND, 'Esa categoría no existe.');
    return;
  }

  // metadata necesita serializarse antes de armar el SET dinámico
  const bodyForUpdate = {
    ...req.body,
    metadata: req.body.metadata !== undefined ? JSON.stringify(req.body.metadata) : undefined
  };

  const { sets, vals } = buildUpdateSet(bodyForUpdate, {
    name: 'name',
    emoji: 'emoji',
    orderIndex: 'order_index',
    metadata: 'metadata'
  });

  let current: CategoryRow = existing;
  if (sets.length > 0) {
    await pool.execute(`UPDATE categories SET ${sets.join(', ')} WHERE id = ?`, [...vals, id]);
    current = (await findCategoryById(id)) as CategoryRow;
  }

  const category = toCategoryDTO(current);

  res.json(category);
}));

// DELETE /api/categories/:id - Delete category
router.delete('/:id', validateParams(schemas.idParam), requireChild, asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.params as Record<string, string>;

  const [result] = await pool.execute<ResultSetHeader>('DELETE FROM categories WHERE id = ?', [id]);

  if (result.affectedRows === 0) {
    apiError(res, 404, ERROR_CODES.CATEGORY_NOT_FOUND, 'Esa categoría no existe.');
    return;
  }

  res.status(204).end();
}));

export default router;
