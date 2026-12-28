import type { Router, Request, Response } from 'express';
import type { RowDataPacket } from 'mysql2';
import { pool } from '../services/database.js';
import { validateParams, schemas } from '../middleware/validation.js';
import { requireParentOrg } from '../middleware/auth.js';
import { ERROR_CODES, apiError, internalError } from '../errors.js';
import { getRewardPrerequisiteStatus } from '../services/rewardPrerequisites.js';
import { parentOwnsReward, type IdRow } from './rewards-shared.js';

interface PrerequisiteConfigRow extends RowDataPacket {
  taskId: string;
  taskName: string;
  daysOfWeek: string;
  enabled: number;
  sortOrder: number;
}

/** Cuerpo sin validar de PUT /:id/prerequisites; se valida a mano abajo. */
interface PrerequisiteBody {
  taskId?: unknown;
  daysOfWeek?: unknown;
  enabled?: unknown;
}

/**
 * Registra las rutas de prerequisitos de premios en el router de rewards.
 * Se llama en el mismo punto donde estaban definidas para conservar el orden de matching.
 */
export function registerPrerequisiteRoutes(router: Router): void {
  // GET /api/rewards/:id/prerequisites: applies only to the signed-in child.
  router.get('/:id/prerequisites', validateParams(schemas.idParam), async (req: Request, res: Response) => {
    try {
      const childId = req.childId!;
      const rewardId = req.params.id as string;
      const [rows] = await pool.execute<IdRow[]>(
        'SELECT id FROM rewards WHERE id=? AND child_id=? LIMIT 1',
        [rewardId, childId]
      );
      if (!rows.length) {
        return apiError(res, 404, ERROR_CODES.REWARD_NOT_FOUND, 'Ese premio no existe.');
      }
      res.json(await getRewardPrerequisiteStatus(childId, rewardId));
    } catch (error) {
      internalError(res, 'Error fetching reward prerequisites', error);
    }
  });

  router.get('/:id/prerequisites/config', requireParentOrg, validateParams(schemas.idParam),
    async (req: Request, res: Response) => {
      try {
        if (!(await parentOwnsReward(req, (req.params.id as string)))) {
          return apiError(res, 404, ERROR_CODES.REWARD_NOT_FOUND, 'Ese premio no existe.');
        }
        const [rows] = await pool.execute<PrerequisiteConfigRow[]>(
          `SELECT p.task_id AS taskId, t.name AS taskName, p.days_of_week AS daysOfWeek,
                  p.enabled, p.sort_order AS sortOrder
             FROM reward_prerequisites p
             JOIN tasks t ON t.id=p.task_id AND t.child_id=p.child_id
            WHERE p.child_id=? AND p.reward_id=? ORDER BY p.sort_order,p.id`,
          [req.childId!, req.params.id]
        );
        res.json(rows);
      } catch (error) {
        internalError(res, 'Error fetching prerequisites configuration', error);
      }
    }
  );

  router.put('/:id/prerequisites', requireParentOrg, validateParams(schemas.idParam),
    async (req: Request, res: Response) => {
      try {
        if (!(await parentOwnsReward(req, (req.params.id as string)))) {
          return apiError(res, 404, ERROR_CODES.REWARD_NOT_FOUND, 'Ese premio no existe.');
        }
        const { taskId, daysOfWeek, enabled }: PrerequisiteBody = req.body ?? {};
        const days = typeof daysOfWeek === 'string'
          ? daysOfWeek.split(',').map((day: string) => Number(day.trim()))
          : [];
        if (typeof taskId !== 'string' || !taskId || taskId.length > 50 ||
            !days.length || days.some((n: number) => !Number.isInteger(n) || n < 1 || n > 7) ||
            new Set(days).size !== days.length || typeof enabled !== 'boolean') {
          return apiError(res, 400, ERROR_CODES.MISSING_REQUIRED_FIELDS,
            'Selecciona una actividad, los días de la semana y su estado.');
        }
        const [tasks] = await pool.execute<IdRow[]>(
          'SELECT id FROM tasks WHERE id=? AND child_id=? LIMIT 1',
          [taskId, req.childId!]
        );
        if (!tasks.length) {
          return apiError(res, 404, ERROR_CODES.TASK_NOT_FOUND, 'Esa actividad no existe.');
        }
        await pool.execute(
          `INSERT INTO reward_prerequisites
            (child_id,reward_id,task_id,days_of_week,enabled)
            VALUES (?,?,?,?,?)
            ON DUPLICATE KEY UPDATE days_of_week=VALUES(days_of_week),
                                    enabled=VALUES(enabled)`,
          [req.childId!, req.params.id, taskId, days.join(','), enabled ? 1 : 0]
        );
        res.json({ ok: true, status: await getRewardPrerequisiteStatus(req.childId!, (req.params.id as string)) });
      } catch (error) {
        internalError(res, 'Error saving reward prerequisite', error);
      }
    }
  );

  router.delete('/:id/prerequisites/:taskId', requireParentOrg,
    async (req: Request, res: Response) => {
      try {
        if (!(await parentOwnsReward(req, (req.params.id as string)))) {
          return apiError(res, 404, ERROR_CODES.REWARD_NOT_FOUND, 'Ese premio no existe.');
        }
        await pool.execute(
          'DELETE FROM reward_prerequisites WHERE child_id=? AND reward_id=? AND task_id=?',
          [req.childId!, req.params.id, req.params.taskId]
        );
        res.json({ ok: true });
      } catch (error) {
        internalError(res, 'Error deleting reward prerequisite', error);
      }
    }
  );
}
