import { Router, Request, Response } from 'express';
import { pool } from '../services/database.js';
import { ERROR_CODES, apiError, internalError } from '../errors.js';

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
    if (!org) return apiError(res, 404, ERROR_CODES.FAMILY_NOT_FOUND, 'No encontramos esa familia.', { slug });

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
      // defaultChildId: only set when unambiguous (exactly one active child).
      // With zero (not onboarded yet) or multiple (a real second child), there
      // is no default — guessing one would silently show the wrong kid's
      // data. Callers with multiple children must select one explicitly.
      defaultChildId: (childRows as any[]).length === 1 ? (childRows as any[])[0].id : null,
    });
  } catch (err) {
    internalError(res, 'Error resolving family slug', err);
  }
});

export default router;
