import { Router, type Request, type Response } from 'express';
import { loadWeeklySummary } from '../services/weeklySummary.js';
import { isValidDate } from '../services/weeklySummaryAgg.js';
import { ERROR_CODES, apiError, internalError } from '../errors.js';

const router = Router();

// GET /api/stats/weekly-summary?week=YYYY-MM-DD  (cualquier fecha de la semana; por defecto la actual)
// Montado con requireChild + requireParentOrg: solo padre/madre; el niño se resuelve igual que en las demás lecturas del admin.
router.get('/', async (req: Request, res: Response) => {
  try {
    const week = typeof req.query.week === 'string' ? req.query.week : undefined;
    if (week !== undefined && !isValidDate(week)) {
      return apiError(res, 400, ERROR_CODES.INVALID_DATE_FORMAT, 'El parámetro week debe ser una fecha YYYY-MM-DD.');
    }
    res.json(await loadWeeklySummary(req.childId as number, week));
  } catch (err) {
    internalError(res, 'Error generando el resumen semanal', err);
  }
});

export default router;
