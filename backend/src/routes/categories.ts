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

const router = Router();

// GET /api/categories - Get all categories
router.get('/', async (req: Request, res: Response) => {
  try {
    const records = await getAllRecords<Category>(TABLES.CATEGORIES, {
      sort: [
        { field: 'type', direction: 'asc' },
        { field: 'order_index', direction: 'asc' }
      ]
    });

    const categories = records.map(r => {
      const cat = mapFields<any>(r);
      return {
        id: cat.categoryId,
        name: cat.name,
        emoji: cat.emoji,
        type: cat.type,
        applicableTo: cat.applicableTo,
        orderIndex: cat.orderIndex,
        metadata: cat.metadata ? JSON.parse(cat.metadata) : undefined
      };
    });

    res.json(categories);
  } catch (error) {
    console.error('Error fetching categories from database:', error);
    res.status(500).json({ error: 'Failed to fetch categories' });
  }
});

// GET /api/categories/type/:type - Get categories by type
router.get('/type/:type', async (req: Request, res: Response) => {
  try {
    const { type } = req.params;
    
    // Validar tipo
    const validTypes = ['skill', 'task_type', 'reward_type', 'time_slot'];
    if (!validTypes.includes(type)) {
      return res.status(400).json({ error: 'Invalid category type' });
    }

    const records = await findRecordsByField<Category>(TABLES.CATEGORIES, 'type', type);

    const categories = records.map(r => ({
      id: r.fields.category_id,
      name: r.fields.name,
      emoji: r.fields.emoji,
      type: r.fields.type,
      applicableTo: r.fields.applicable_to,
      orderIndex: r.fields.order_index,
      metadata: r.fields.metadata ? JSON.parse(r.fields.metadata) : undefined
    })).sort((a, b) => (a.orderIndex || 0) - (b.orderIndex || 0));

    res.json(categories);
  } catch (error) {
    console.error('Error fetching categories by type from database:', error);
    res.status(500).json({ error: 'Failed to fetch categories' });
  }
});

// GET /api/categories/:id - Get category by ID
router.get('/:id', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const records = await findRecordsByField<Category>(TABLES.CATEGORIES, 'category_id', id);

    if (records.length === 0) {
      return res.status(404).json({ error: 'Category not found' });
    }

    const r = records[0];
    const category = {
      id: r.fields.category_id,
      name: r.fields.name,
      emoji: r.fields.emoji,
      type: r.fields.type,
      applicableTo: r.fields.applicable_to,
      orderIndex: r.fields.order_index,
      metadata: r.fields.metadata ? JSON.parse(r.fields.metadata) : undefined
    };

    res.json(category);
  } catch (error) {
    console.error('Error fetching category from database:', error);
    res.status(500).json({ error: 'Failed to fetch category' });
  }
});

// POST /api/categories - Create new category
router.post('/', async (req: Request, res: Response) => {
  try {
    const { id, name, emoji, type, applicableTo, orderIndex, metadata } = req.body;

    if (!id || !name || !emoji || !type || !applicableTo) {
      return res.status(400).json({ error: 'Missing required fields' });
    }

    // Validar tipo
    const validTypes = ['skill', 'task_type', 'reward_type', 'time_slot'];
    if (!validTypes.includes(type)) {
      return res.status(400).json({ error: 'Invalid category type' });
    }

    const newRecord = await createRecord<Category>(TABLES.CATEGORIES, {
      category_id: id,
      name,
      emoji,
      type,
      applicable_to: applicableTo,
      order_index: orderIndex || 0,
      metadata: metadata ? JSON.stringify(metadata) : undefined
    });

    const category = {
      id: newRecord.fields.category_id,
      name: newRecord.fields.name,
      emoji: newRecord.fields.emoji,
      type: newRecord.fields.type,
      applicableTo: newRecord.fields.applicable_to,
      orderIndex: newRecord.fields.order_index,
      metadata: newRecord.fields.metadata ? JSON.parse(newRecord.fields.metadata) : undefined
    };

    res.status(201).json(category);
  } catch (error) {
    console.error('Error creating category in database:', error);
    res.status(500).json({ error: 'Failed to create category' });
  }
});

// PUT /api/categories/:id - Update category
router.put('/:id', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { name, emoji, orderIndex, metadata } = req.body;

    // Buscar el record existente
    const records = await findRecordsByField<Category>(TABLES.CATEGORIES, 'category_id', id);

    if (records.length === 0) {
      return res.status(404).json({ error: 'Category not found' });
    }

    const recordId = records[0].id;
    const updates: Partial<Category> = {};

    if (name !== undefined) updates.name = name;
    if (emoji !== undefined) updates.emoji = emoji;
    if (orderIndex !== undefined) updates.order_index = orderIndex;
    if (metadata !== undefined) updates.metadata = JSON.stringify(metadata);

    const updatedRecord = await updateRecord<Category>(TABLES.CATEGORIES, recordId, updates);

    const category = {
      id: updatedRecord.fields.category_id,
      name: updatedRecord.fields.name,
      emoji: updatedRecord.fields.emoji,
      type: updatedRecord.fields.type,
      applicableTo: updatedRecord.fields.applicable_to,
      orderIndex: updatedRecord.fields.order_index,
      metadata: updatedRecord.fields.metadata ? JSON.parse(updatedRecord.fields.metadata) : undefined
    };

    res.json(category);
  } catch (error) {
    console.error('Error updating category in database:', error);
    res.status(500).json({ error: 'Failed to update category' });
  }
});

// DELETE /api/categories/:id - Delete category
router.delete('/:id', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;

    // Buscar el record existente
    const records = await findRecordsByField<Category>(TABLES.CATEGORIES, 'category_id', id);

    if (records.length === 0) {
      return res.status(404).json({ error: 'Category not found' });
    }

    const recordId = records[0].id;
    await deleteRecord(TABLES.CATEGORIES, recordId);

    res.json({ success: true, message: 'Category deleted successfully' });
  } catch (error) {
    console.error('Error deleting category from database:', error);
    res.status(500).json({ error: 'Failed to delete category' });
  }
});

export default router;
