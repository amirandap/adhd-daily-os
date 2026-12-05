/**
 * Ruta de Monitoreo — solo expone la config de Home Assistant para el panel
 * de admin / bootstrap del navegador. Los endpoints de stats/cache/batch/health
 * se eliminaron (sin callers en el frontend y solo protegidos por la API key).
 */
import express from 'express';
import { requireChild } from '../middleware/auth.js';

const router = express.Router();

// Requiere una sesión válida y revocable (niña o padre); la API key sola no basta.
router.use(requireChild);

/**
 * GET /api/monitoring/homeassistant/env-urls
 * Exposes the env-configured HA URLs and long-lived access token so the admin
 * panel / browser bootstrap can auto-fill localStorage config.
 *
 * SECURITY / design tradeoff: HA_TOKEN grants control over the household's
 * smart-home devices and is process-wide (not per-tenant). The browser calls
 * HA directly on the LAN (homeassistant.browser.ts), so it genuinely needs the
 * token client-side; the mitigation is that it is only returned to a
 * verified, revocable session (child PIN JWT with a live `sid`, or parent) and
 * never to the bare API key. The kid's tablet is the device that triggers
 * physical rewards, so it must be able to fetch it; parent-only would silently
 * break the browser HA fallback. initHABrowserConfig runs on every load and
 * treats a non-2xx as "skip".
 */
router.get('/homeassistant/env-urls', (req, res) => {
  res.json({
    internalUrl: process.env.HA_URL_INTERNAL?.trim() || null,
    externalUrl: process.env.HA_URL_EXTERNAL?.trim() || null,
    token: process.env.HA_TOKEN?.trim() || null,
  });
});

export default router;
