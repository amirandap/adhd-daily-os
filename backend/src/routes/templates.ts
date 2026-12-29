import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { pool } from '../services/database.js';
import { exportTemplate, importTemplate, templateSchema } from '../services/templates.js';
import { internalError } from '../errors.js';

const router = Router();

/** El niño de la sesión debe pertenecer a la organización del padre (defensa en profundidad multi-tenant). */
async function childBelongsToOrg(childId: number | undefined, organizationId: string | undefined): Promise<boolean> {
  if (!childId || !organizationId) return false;
  const [rows] = await pool.execute(
    'SELECT 1 FROM children WHERE id = ? AND organization_id = ? LIMIT 1', [childId, organizationId]
  ) as any[];
  return rows.length > 0;
}

// GET /api/templates/export — JSON sin ids, saldos, historial ni datos personales.
router.get('/export', async (req: Request, res: Response) => {
  try {
    if (!(await childBelongsToOrg(req.childId, req.organizationId))) {
      return res.status(403).json({ error: 'Forbidden', message: 'No tienes acceso a este perfil.' });
    }
    const data = await exportTemplate(req.childId!);
    res.setHeader('Content-Disposition', 'attachment; filename="chichirutinas-configuracion.json"');
    res.json(data);
  } catch (err) {
    internalError(res, 'Error exportando la configuración', err);
  }
});

// POST /api/templates/import[?dryRun=1] — crea (nunca pisa) y omite duplicados por nombre.
router.post('/import', async (req: Request, res: Response) => {
  try {
    if (!(await childBelongsToOrg(req.childId, req.organizationId))) {
      return res.status(403).json({ error: 'Forbidden', message: 'No tienes acceso a este perfil.' });
    }
    const parsed = templateSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: 'Validation failed',
        message: 'El archivo no es una configuración válida.',
        details: parsed.error.issues.slice(0, 20).map((e: z.ZodIssue) => ({ field: e.path.join('.'), message: e.message })),
      });
    }
    const dryRun = req.query.dryRun === '1' || req.query.dryRun === 'true';
    res.json(await importTemplate(req.childId!, parsed.data, dryRun));
  } catch (err) {
    internalError(res, 'Error importando la configuración', err);
  }
});

export default router;
