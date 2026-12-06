/**
 * GET /api/settings/sensory — perfil sensorial de la niña (requireChild: la app
 *                             de la niña lo lee en cada carga).
 * PUT /api/settings/sensory — solo padres (requireParentOrg).
 *
 * Se guarda como JSON en task_settings.sensory_settings (migración 021). Si la
 * columna aún no existe, GET devuelve los defaults y PUT responde 503.
 */

import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { pool } from '../services/mysql.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { requireParentOrg } from '../middleware/auth.js';

const router = Router();

export const SENSORY_LEVELS = ['calmo', 'normal', 'festivo'] as const;

export const sensorySchema = z.object({
  level: z.enum(SENSORY_LEVELS),
  sounds: z.boolean(),
  confetti: z.boolean(),
  celebrations: z.boolean(),
  haptics: z.boolean(),
  largeText: z.boolean(),
}).strict();

export type SensorySettings = z.infer<typeof sensorySchema>;

export const DEFAULT_SENSORY: SensorySettings = {
  level: 'normal',
  sounds: true,
  confetti: true,
  celebrations: true,
  haptics: true,
  largeText: false,
};

const isMissingColumn = (err: unknown): boolean =>
  (err as { code?: string })?.code === 'ER_BAD_FIELD_ERROR';

/** Parsea el JSON guardado; cualquier valor inválido cae a los defaults campo a campo. */
export function parseSensory(raw: unknown): SensorySettings {
  if (typeof raw !== 'string' || raw === '') return { ...DEFAULT_SENSORY };
  try {
    const obj = JSON.parse(raw) as Record<string, unknown>;
    const out: SensorySettings = { ...DEFAULT_SENSORY };
    if (typeof obj.level === 'string' && (SENSORY_LEVELS as readonly string[]).includes(obj.level)) {
      out.level = obj.level as SensorySettings['level'];
    }
    for (const k of ['sounds', 'confetti', 'celebrations', 'haptics', 'largeText'] as const) {
      if (typeof obj[k] === 'boolean') out[k] = obj[k] as boolean;
    }
    return out;
  } catch {
    return { ...DEFAULT_SENSORY };
  }
}

const readSensory = async (childId: number): Promise<SensorySettings> => {
  try {
    const [rows] = await pool.execute(
      `SELECT sensory_settings FROM task_settings WHERE child_id = ?`,
      [childId]
    );
    return parseSensory((rows as any[])[0]?.sensory_settings);
  } catch (err) {
    if (isMissingColumn(err)) return { ...DEFAULT_SENSORY };
    throw err;
  }
};

router.get('/', asyncHandler(async (req: Request, res: Response) => {
  res.json(await readSensory(req.childId!));
}));

router.put('/', requireParentOrg, asyncHandler(async (req: Request, res: Response) => {
  const parsed = sensorySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Perfil sensorial inválido', details: parsed.error.flatten() });
    return;
  }
  try {
    await pool.execute(
      `INSERT INTO task_settings (child_id, sensory_settings) VALUES (?, ?)
       ON DUPLICATE KEY UPDATE sensory_settings = VALUES(sensory_settings)`,
      [req.childId!, JSON.stringify(parsed.data)]
    );
  } catch (err) {
    if (isMissingColumn(err)) {
      res.status(503).json({ error: 'Falta aplicar la migración 021_child_sensory_settings.sql' });
      return;
    }
    throw err;
  }
  res.json(parsed.data);
}));

export default router;
