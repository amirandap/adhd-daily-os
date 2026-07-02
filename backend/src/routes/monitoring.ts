/**
 * Ruta de Monitoreo de Optimizaciones
 * Endpoint para ver estadísticas de cache, rate limiter y batch queue
 */
import express from 'express';
import { cache } from '../utils/cache.js';
import { databaseRateLimiter } from '../utils/rateLimiter.js';
import { batchQueue } from '../utils/batchQueue.js';
import { HomeAssistantService, type HaNetworkMode } from '../services/homeassistant.service.js';

const router = express.Router();

/**
 * GET /api/monitoring/stats
 * Obtener estadísticas de todas las optimizaciones
 */
router.get('/stats', (req, res) => {
  try {
    const stats = {
      timestamp: new Date().toISOString(),
      cache: cache.getStats(),
      rateLimiter: databaseRateLimiter.getStats(),
      batchQueue: batchQueue.getStats(),
      optimizations: {
        caching: '✅ Enabled (60s TTL)',
        rateLimiting: '✅ Enabled (4 req/s)',
        batching: '✅ Enabled (2s window, max 10 ops)',
        debouncing: '✅ Available via updateRecordDebounced',
      }
    };

    res.json(stats);
  } catch (error) {
    console.error('Error getting monitoring stats:', error);
    res.status(500).json({ error: 'Failed to get stats' });
  }
});

/**
 * POST /api/monitoring/cache/clear
 * Limpiar todo el cache
 */
router.post('/cache/clear', (req, res) => {
  try {
    cache.clear();
    res.json({ 
      success: true, 
      message: 'Cache cleared successfully' 
    });
  } catch (error) {
    console.error('Error clearing cache:', error);
    res.status(500).json({ error: 'Failed to clear cache' });
  }
});

/**
 * POST /api/monitoring/batch/flush
 * Forzar flush de todas las operaciones pendientes en batch queue
 */
router.post('/batch/flush', async (req, res) => {
  try {
    await batchQueue.flushAll();
    res.json({ 
      success: true, 
      message: 'Batch queue flushed successfully' 
    });
  } catch (error) {
    console.error('Error flushing batch queue:', error);
    res.status(500).json({ error: 'Failed to flush batch queue' });
  }
});

/**
 * GET /api/monitoring/health
 * Health check con información de optimizaciones
 */
router.get('/health', (req, res) => {
  const cacheStats = cache.getStats();
  const rateLimiterStats = databaseRateLimiter.getStats();
  const batchStats = batchQueue.getStats();

  const health = {
    status: 'OK',
    timestamp: new Date().toISOString(),
    optimizations: {
      cache: {
        status: 'active',
        size: cacheStats.size,
        ttl: `${cacheStats.ttl / 1000}s`
      },
      rateLimiter: {
        status: 'active',
        queueSize: rateLimiterStats.queueSize,
        requestsThisSecond: rateLimiterStats.requestsThisSecond,
        maxPerSecond: rateLimiterStats.maxRequestsPerSecond
      },
      batchQueue: {
        status: 'active',
        totalPending: batchStats.totalPending
      }
    }
  };

  res.json(health);
});

/**
 * GET /api/monitoring/homeassistant
 * Verificar conectividad de Home Assistant en endpoints configurados
 */
router.get('/homeassistant', async (req, res) => {
  try {
    const status = await HomeAssistantService.getConnectionStatus();
    res.json({
      timestamp: new Date().toISOString(),
      homeAssistant: status
    });
  } catch (error) {
    console.error('Error getting Home Assistant status:', error);
    res.status(500).json({ error: 'Failed to get Home Assistant status' });
  }
});

/**
 * GET /api/monitoring/homeassistant/network-mode
 * Obtener el modo de red actual de Home Assistant
 */
router.get('/homeassistant/network-mode', async (req, res) => {
  try {
    const mode = await HomeAssistantService.getNetworkMode();
    res.json({ networkMode: mode });
  } catch (error) {
    res.status(500).json({ error: 'Failed to get HA network mode' });
  }
});

/**
 * PUT /api/monitoring/homeassistant/network-mode
 * Cambiar el modo de red de Home Assistant
 * Body: { mode: 'internal' | 'external' | 'auto' }
 */
router.put('/homeassistant/network-mode', async (req, res) => {
  try {
    const { mode } = req.body as { mode: HaNetworkMode };
    if (!['internal', 'external', 'auto'].includes(mode)) {
      return res.status(400).json({ error: 'mode must be: internal | external | auto' });
    }
    await HomeAssistantService.setNetworkMode(mode);
    res.json({ ok: true, networkMode: mode });
  } catch (error) {
    console.error('Error setting HA network mode:', error);
    res.status(500).json({ error: 'Failed to set HA network mode' });
  }
});

/**
 * GET /api/monitoring/homeassistant/env-urls
 * Exposes the env-configured HA URLs and long-lived access token so the admin
 * panel / browser bootstrap can auto-fill localStorage config.
 *
 * SECURITY (not fixed here, flagged for follow-up): HA_TOKEN grants control
 * over the physical household's smart-home devices, and it's process-wide
 * (one set of env vars for the whole server), not per-tenant. Today it's
 * protected the same way every other route is — the shared X-API-Key — but
 * that key is a single global secret baked into every tenant's frontend
 * bundle (see VITE_API_KEY), so once a second real organization exists on
 * this deployment, they'd be able to read the first household's HA token too.
 * Both current callers (AdminPanel.tsx, homeassistant.browser.ts) call this
 * with only the API key, no JWT — so gating this on req.userRole/organizationId
 * isn't possible without first threading a Bearer token through those two
 * frontend call sites. Real fix is per-tenant API keys/HA config, tracked
 * separately rather than half-done here in a way that breaks the one real
 * household currently relying on this endpoint.
 */
router.get('/homeassistant/env-urls', (req, res) => {
  res.json({
    internalUrl: process.env.HA_URL_INTERNAL?.trim() || null,
    externalUrl: process.env.HA_URL_EXTERNAL?.trim() || null,
    token: process.env.HA_TOKEN?.trim() || null,
  });
});

export default router;
