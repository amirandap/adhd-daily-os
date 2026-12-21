import { Router, Request, Response } from 'express';
import type { RowDataPacket } from 'mysql2';
import { pool } from '../services/database.js';
import { ERROR_CODES, apiError, internalError } from '../errors.js';
import { slugify } from '../utils/slug.js';

/**
 * GET /api/child-screen/:familySlug/:childSlug — valida que `/:familia/:nino` (la pantalla del niño)
 * pertenezca a la organización de la SESIÓN (JWT de PIN o cookie del padre). Se monta con
 * `requireOrganization`, así que sin sesión es 401.
 *
 * Todo lo que no calza responde 404 con el mismo cuerpo — familia inexistente, familia ajena, niño
 * inexistente, inactivo, ajeno o ambiguo — para que la ruta no sirva de oráculo de "¿existe esa familia?".
 * Una sesión de niño solo abre la pantalla de SU niño. No concede permisos: solo confirma la identidad
 * de la ruta; los datos siguen saliendo de requireChild como siempre.
 */
const router = Router();

const SLUG_FORMAT = /^[a-z0-9][a-z0-9-]{0,99}$/;

const notFound = (res: Response) =>
  apiError(res, 404, ERROR_CODES.CHILD_NOT_FOUND, 'No encontramos esa pantalla.');

router.get('/:familySlug/:childSlug', async (req: Request, res: Response) => {
  try {
    const familySlug = String(req.params.familySlug ?? '').toLowerCase();
    const childSlug = String(req.params.childSlug ?? '').toLowerCase();
    if (!req.organizationId || !SLUG_FORMAT.test(familySlug) || !SLUG_FORMAT.test(childSlug)) {
      return notFound(res);
    }

    // La organización de la sesión debe ser la del slug de la URL (no se busca la del slug solo).
    const [orgRows] = await pool.execute<RowDataPacket[]>(
      'SELECT id, slug FROM `organization` WHERE id = ? AND slug = ?',
      [req.organizationId, familySlug]
    );
    if (!orgRows[0]) return notFound(res);

    const [childRows] = await pool.execute<RowDataPacket[]>(
      'SELECT id, name, slug, avatar_emoji FROM children WHERE organization_id = ? AND active = TRUE ORDER BY id ASC',
      [req.organizationId]
    );
    // `children.slug` puede ser NULL (hijos anteriores al onboarding): se cae al slug del nombre.
    const matches = childRows.filter(c => (c.slug ? String(c.slug).toLowerCase() : slugify(String(c.name))) === childSlug);
    if (matches.length !== 1) return notFound(res); // sin match, o ambiguo: nunca se adivina
    const child = matches[0];

    // Sesión de niño (PIN): solo su propia pantalla.
    if (req.childId !== undefined && req.childId !== null && Number(req.childId) !== Number(child.id)) {
      return notFound(res);
    }

    res.json({
      familySlug,
      childSlug,
      childId: Number(child.id),
      name: child.name,
      emoji: child.avatar_emoji ?? null,
    });
  } catch (err) {
    internalError(res, 'Error resolving child screen', err);
  }
});

export default router;
