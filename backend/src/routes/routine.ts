import { Router, type Response } from 'express';
import { z } from 'zod';
import { requireParentOrg } from '../middleware/auth.js';
import { internalError } from '../errors.js';
import {
  advanceRoutineBlock, getRoutineState, RoutineError, routineScheduleSchema, saveRoutineSchedule,
} from '../services/routine.js';

const router = Router();

function respondError(res: Response, error: unknown) {
  if (error instanceof RoutineError) {
    return res.status(error.status).json({
      code: error.code, error: error.code.toLowerCase(), message: error.message,
      ...(error.details ? { details: error.details } : {}),
    });
  }
  return internalError(res, 'Error processing routine schedule', error);
}

router.get('/', async (req, res) => {
  try { res.json(await getRoutineState(req.childId!)); }
  catch (error) { respondError(res, error); }
});

router.put('/', requireParentOrg, async (req, res) => {
  const parsed = routineScheduleSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ code: 'ROUTINE_INVALID_SCHEDULE', error: 'routine_invalid_schedule',
      message: 'Revisa los bloques y el horario.', details: parsed.error.flatten() });
  }
  try {
    await saveRoutineSchedule(req.childId!, req.organizationId!, parsed.data);
    res.json(await getRoutineState(req.childId!));
  } catch (error) { respondError(res, error); }
});

const advanceSchema = z.object({ action: z.enum(['visited', 'skipped']).default('visited') }).strict();
router.post('/blocks/:id/advance', async (req, res) => {
  const parsed = advanceSchema.safeParse(req.body ?? {});
  if (!parsed.success) return res.status(400).json({ code: 'ROUTINE_INVALID_ACTION', error: 'routine_invalid_action', message: 'Indica si visitaste o saltaste la tienda.' });
  try { res.json(await advanceRoutineBlock(req.childId!, req.params.id, parsed.data.action)); }
  catch (error) { respondError(res, error); }
});

export default router;
