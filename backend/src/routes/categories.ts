import { Router, Request, Response } from 'express';
import {
  TABLES,
  getAllRecords,
  findRecordsByField,
  createRecord,
  updateRecord,
  deleteRecord,
  type Category as Category
} from '../services/database.js';
import { mapFields } from '../utils/mappers.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { buildUpdateSet } from '../utils/sqlUpdateBuilder.js';
import { requireChild } from '../middleware/auth.js';
import { validateParams, schemas } from '../middleware/validation.js';
import { ERROR_CODES, apiError } from '../errors.js';

const router = Router();

const VALID_CATEGORY_TYPES = ['skill', 'task_type', 'reward_type', 'time_slot'];

export interface CategoryDTO {
  id: string;
  name: string;
  emoji: string;
  type: string;
  applicableTo: string;
  orderIndex: number;
  metadata: any;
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
  const records = filter.type
    ? await findRecordsByField<Category>(TABLES.CATEGORIES, 'type', filter.type)
    : await getAllRecords<Category>(TABLES.CATEGORIES, {
        sort: [
          { field: 'type', direction: 'asc' },
          { field: 'order_index', direction: 'asc' }
        ]
      });

  let categories: CategoryDTO[] = records.map(r => {
    const cat = mapFields<any>(r);
    return {
      id: cat.id ?? cat.categoryId,
      name: cat.name,
      emoji: cat.emoji,
      type: cat.type,
      applicableTo: cat.applicableTo,
      orderIndex: cat.orderIndex,
      metadata: cat.metadata ? JSON.parse(cat.metadata) : undefined
    };
  });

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
  const { type } = req.params;

  if (!VALID_CATEGORY_TYPES.includes(type)) {
    apiError(res, 400, ERROR_CODES.INVALID_CATEGORY_TYPE, 'Ese tipo de categoría no es válido.', { field: 'type', allowed: VALID_CATEGORY_TYPES });
    return;
  }

  const categories = await fetchCategories({ type });
  res.json(categories);
}));

// GET /api/categories/:id - Get category by ID
router.get('/:id', validateParams(schemas.idParam), asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.params;
  const records = await findRecordsByField<Category>(TABLES.CATEGORIES, 'id', id);

  if (records.length === 0) {
    apiError(res, 404, ERROR_CODES.CATEGORY_NOT_FOUND, 'Esa categoría no existe.');
    return;
  }

  const r = records[0];
  const category = {
    id: r.id,
    name: r.fields.name,
    emoji: r.fields.emoji,
    type: r.fields.type,
    applicableTo: r.fields.applicable_to,
    orderIndex: r.fields.order_index,
    metadata: r.fields.metadata ? JSON.parse(r.fields.metadata) : undefined
  };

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

  const newRecord = await createRecord<Category>(TABLES.CATEGORIES, {
    id,
    name,
    emoji,
    type,
    applicable_to: applicableTo,
    order_index: orderIndex || 0,
    // mysql2 rechaza `undefined`: sin metadata va NULL
    metadata: metadata ? JSON.stringify(metadata) : null
  });

  const category = {
    id: newRecord.id,
    name: newRecord.fields.name,
    emoji: newRecord.fields.emoji,
    type: newRecord.fields.type,
    applicableTo: newRecord.fields.applicable_to,
    orderIndex: newRecord.fields.order_index,
    metadata: newRecord.fields.metadata ? JSON.parse(newRecord.fields.metadata) : undefined
  };

  res.status(201).json(category);
}));

// PATCH /api/categories/:id - Update category (partial update; was PUT — only
// whatever fields are present in the body get updated, which is PATCH
// semantics, not full-resource-replacement PUT semantics)
router.patch('/:id', validateParams(schemas.idParam), requireChild, asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.params;

  // Buscar el record existente
  const records = await findRecordsByField<Category>(TABLES.CATEGORIES, 'id', id);

  if (records.length === 0) {
    apiError(res, 404, ERROR_CODES.CATEGORY_NOT_FOUND, 'Esa categoría no existe.');
    return;
  }

  const recordId = records[0].id;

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

  // updateRecord() espera un objeto de campos (no una cláusula SQL cruda),
  // así que reconstruimos el objeto a partir de sets/vals.
  const updates: Partial<Category> = Object.fromEntries(
    sets.map((set, i) => [set.slice(0, set.indexOf(' = ')), vals[i]])
  );

  const updatedRecord = await updateRecord<Category>(TABLES.CATEGORIES, recordId, updates);

  const category = {
    id: updatedRecord.id,
    name: updatedRecord.fields.name,
    emoji: updatedRecord.fields.emoji,
    type: updatedRecord.fields.type,
    applicableTo: updatedRecord.fields.applicable_to,
    orderIndex: updatedRecord.fields.order_index,
    metadata: updatedRecord.fields.metadata ? JSON.parse(updatedRecord.fields.metadata) : undefined
  };

  res.json(category);
}));

// DELETE /api/categories/:id - Delete category
router.delete('/:id', validateParams(schemas.idParam), requireChild, asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.params;

  // Buscar el record existente
  const records = await findRecordsByField<Category>(TABLES.CATEGORIES, 'id', id);

  if (records.length === 0) {
    apiError(res, 404, ERROR_CODES.CATEGORY_NOT_FOUND, 'Esa categoría no existe.');
    return;
  }

  const recordId = records[0].id;
  await deleteRecord(TABLES.CATEGORIES, recordId);

  res.status(204).end();
}));

export default router;
