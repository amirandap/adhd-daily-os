import { Router, type Response } from 'express';
import { z } from 'zod';
import { internalError } from '../errors.js';
import { strictLimiter } from '../middleware/rateLimiters.js';
import { CalendarFeedError, deleteFeed, getFeedIcs, getFeedStatus, saveFeed } from '../services/calendarFeed.js';

const router = Router();

function respondError(res: Response, error: unknown) {
  if (error instanceof CalendarFeedError) {
    return res.status(error.status).json({ code: error.code, error: error.code.toLowerCase(), message: error.message });
  }
  if ((error as { code?: string })?.code === 'ER_NO_SUCH_TABLE') {
    return res.status(503).json({ code: 'CALENDAR_MIGRATION_REQUIRED', error: 'calendar_migration_required',
      message: 'El calendario necesita la migración 013 antes de poder utilizarse.' });
  }
  return internalError(res, 'Error processing calendar feed', error);
}

/** Estado de la conexión. Nunca devuelve la dirección: puede ser una URL secreta. */
router.get('/feed', async (req, res) => {
  try { res.json(await getFeedStatus(req.childId!)); }
  catch (error) { respondError(res, error); }
});

const connectSchema = z.object({ url: z.string().trim().min(1).max(2048) }).strict();
router.put('/feed', strictLimiter, async (req, res) => {
  const parsed = connectSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ code: 'CALENDAR_INVALID_URL', error: 'calendar_invalid_url', message: 'Pega la dirección del calendario.' });
  }
  try { res.json(await saveFeed(req.childId!, parsed.data.url)); }
  catch (error) { respondError(res, error); }
});

router.delete('/feed', async (req, res) => {
  try { await deleteFeed(req.childId!); res.json({ connected: false }); }
  catch (error) { respondError(res, error); }
});

/** El .ics tal cual; el cliente lo interpreta (recurrencias, EXDATE y ediciones de una ocurrencia). */
router.get('/feed.ics', async (req, res) => {
  try {
    const text = await getFeedIcs(req.childId!, req.query.refresh === '1');
    res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
    res.setHeader('Cache-Control', 'private, no-store');
    res.send(text);
  } catch (error) { respondError(res, error); }
});

export default router;
