import { Router, Request, Response } from 'express';
import { pool, DEFAULT_CHILD_ID } from '../services/database.js';

const router = Router();

// GET /api/family/:slug — resolve slug to family/organization info + default child
router.get('/:slug', async (req: Request, res: Response) => {
  try {
    const { slug } = req.params;

    // Look up organization by slug
    const [orgRows] = await pool.execute(
      `SELECT o.id, o.name, o.slug, o.logo
       FROM \`organization\` o
       WHERE o.slug = ?`,
      [slug]
    ) as any[];

    const org = (orgRows as any[])[0];
    if (!org) return res.status(404).json({ error: 'Familia no encontrada' });

    // Get children associated with this organization
    const [childRows] = await pool.execute(
      `SELECT id, name, emoji FROM children WHERE organization_id = ? AND active = TRUE ORDER BY id ASC`,
      [org.id]
    ) as any[];

    res.json({
      id: org.id,
      name: org.name,
      slug: org.slug,
      logo: org.logo,
      children: childRows,
      // defaultChildId: first child in this org, or global default
      defaultChildId: (childRows as any[])[0]?.id ?? DEFAULT_CHILD_ID,
    });
  } catch (err) {
    console.error('Error resolving family slug:', err);
    res.status(500).json({ error: 'Failed to resolve family' });
  }
});

// GET /api/family — list all families (admin only, currently just public for demo)
router.get('/', async (_req: Request, res: Response) => {
  try {
    const [rows] = await pool.execute(
      `SELECT o.id, o.name, o.slug, o.logo, o.created_at,
              COUNT(m.id) as member_count
       FROM \`organization\` o
       LEFT JOIN \`member\` m ON m.organization_id = o.id
       GROUP BY o.id ORDER BY o.created_at DESC`
    ) as any[];
    res.json(rows);
  } catch (err) {
    console.error('Error fetching families:', err);
    res.status(500).json({ error: 'Failed to fetch families' });
  }
});

export default router;
