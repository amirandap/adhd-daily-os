/**
 * Ruta de Monitoreo de Optimizaciones
 * Endpoint para ver estadísticas de cache, rate limiter y batch queue
 */
import express from 'express';
import { cache } from '../utils/cache.js';
import { databaseRateLimiter } from '../utils/rateLimiter.js';
import { batchQueue } from '../utils/batchQueue.js';
import { HomeAssistantService } from '../services/homeassistant.service.js';
import { requireParentOrg } from '../middleware/auth.js';

import { logger } from '../utils/logger.js';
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
    logger.error('Error getting monitoring stats:', error);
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
    logger.error('Error clearing cache:', error);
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
    logger.error('Error flushing batch queue:', error);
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
    logger.error('Error getting Home Assistant status:', error);
    res.status(500).json({ error: 'Failed to get Home Assistant status' });
  }
});

/**
 * GET /api/monitoring/homeassistant/env-urls
 * Exposes the env-configured HA URLs and long-lived access token so the admin
 * panel / browser bootstrap can auto-fill localStorage config.
 *
 * SECURITY: HA_TOKEN grants control over the physical household's smart-home
 * devices, and it's process-wide (one set of env vars for the whole server),
 * not per-tenant — a shared X-API-Key alone isn't enough. Requires a
 * better-auth parent session (requireParentOrg) on top of the API key.
 * AdminPanel.tsx's caller (HAConfigPanel) already runs behind a parent-only
 * route. homeassistant.browser.ts's initHABrowserConfig runs from App.tsx on
 * every load, with no session guaranteed — same-origin fetch still sends the
 * parent's session cookie when one exists, so it self-configures once a
 * parent is logged in and silently no-ops (it already treats a non-2xx
 * response as "skip") otherwise.
 */
router.get('/homeassistant/env-urls', requireParentOrg, (req, res) => {
  res.json({
    internalUrl: process.env.HA_URL_INTERNAL?.trim() || null,
    externalUrl: process.env.HA_URL_EXTERNAL?.trim() || null,
    token: process.env.HA_TOKEN?.trim() || null,
  });
});

export default router;
