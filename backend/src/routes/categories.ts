import { Router, Request, Response } from 'express';
import {
  TABLES,
  getAllRecords,
  findRecordsByField,
  createRecord,
  updateRecord,
  deleteRecord,
  type AirtableCategory
} from '../services/airtable.js';

const router = Router();

// GET /api/categories - Get all categories
router.get('/', async (req: Request, res: Response) => {
  try {
    const records = await getAllRecords<AirtableCategory>(TABLES.CATEGORIES, {
      sort: [
        { field: 'type', direction: 'asc' },
        { field: 'order_index', direction: 'asc' }
      ]
    });

    const categories = records.map(r => ({
      id: r.fields.category_id,
      name: r.fields.name,
      emoji: r.fields.emoji,
      type: r.fields.type,
      applicableTo: r.fields.applicable_to,
      orderIndex: r.fields.order_index,
      metadata: r.fields.metadata ? JSON.parse(r.fields.metadata) : undefined
    }));

    res.json(categories);
  } catch (error) {
    console.error('Error fetching categories from Airtable:', error);
    res.status(500).json({ error: 'Failed to fetch categories' });
  }
});

// GET /api/categories/:id - Get category by ID
router.get('/:id', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const records = await findRecordsByField<AirtableCategory>(TABLES.CATEGORIES, 'category_id', id);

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
    console.error('Error fetching category from Airtable:', error);
    res.status(500).json({ error: 'Failed to fetch category' });
  }
});

export default router;
