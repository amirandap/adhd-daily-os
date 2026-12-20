import { Router } from 'express';
import { EMBED_CHILD_ID } from '../services/embedToken.js';

const router = Router();

/**
 * GET /api/embed/status — sonda para la página /embed/timeline: confirma que el
 * token sigue vigente (embedAuth ya lo validó) o devuelve 401 si fue revocado.
 * Devuelve el alcance (`read` | `interactive`) para que el frontend sepa qué habilitar.
 * No expone datos de la niña.
 */
router.get('/status', (req, res) => {
  if (!req.embed) {
    return res.status(401).json({ error: 'invalid_embed_token', message: 'Enlace de acceso inválido o revocado.' });
  }
  return res.json({ ok: true, scope: req.embedScope ?? 'read', childId: EMBED_CHILD_ID });
});

export default router;
