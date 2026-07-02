import { Router, Request, Response } from 'express';
import { pool } from '../services/database.js';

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
      `SELECT id, name, avatar_emoji AS emoji FROM children WHERE organization_id = ? AND active = TRUE ORDER BY id ASC`,
      [org.id]
    ) as any[];

    res.json({
      id: org.id,
      name: org.name,
      slug: org.slug,
      logo: org.logo,
      children: childRows,
      // defaultChildId: first active child in this org, or null if none exist yet
      // (no cross-tenant fallback — a stale global default would point at a
      // different organization's child).
      defaultChildId: (childRows as any[])[0]?.id ?? null,
    });
  } catch (err) {
    console.error('Error resolving family slug:', err);
    res.status(500).json({ error: 'Failed to resolve family' });
  }
});

export default router;
