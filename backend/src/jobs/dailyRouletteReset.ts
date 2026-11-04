/**
 * Daily Roulette Reset Job
 *
 * Cron `0 0 * * *` (midnight) — keeps the daily_roulette table tidy.
 *
 * Note: spin selection happens lazily on POST /api/roulette/spin (or remains
 * unspun if the child never opens the app). We only prune historical rows
 * here so the table doesn't grow unbounded.
 */

import cron from 'node-cron';
import { pool } from '../services/database.js';

import { logger } from '../utils/logger.js';
const PRUNE_AFTER_DAYS = 90;

async function pruneOldRouletteEntries(): Promise<void> {
  try {
    const [result] = await pool.execute(
      `DELETE FROM daily_roulette WHERE date < (UTC_DATE() - INTERVAL ? DAY)`,
      [PRUNE_AFTER_DAYS]
    );
    const affected = (result as { affectedRows?: number }).affectedRows ?? 0;
    if (affected > 0) {
      logger.info(`[DailyRoulette] Pruned ${affected} old entries (>${PRUNE_AFTER_DAYS} days).`);
    }
  } catch (err) {
    console.error('[DailyRoulette] Error pruning old entries:', err);
  }
}

export function startDailyRouletteReset(): void {
  // Run once at midnight UTC
  cron.schedule('0 0 * * *', () => {
    pruneOldRouletteEntries().catch((err) =>
      console.error('[DailyRoulette] Reset job error:', err)
    );
  });

  console.warn('[DailyRoulette] Daily reset job scheduled (00:00 UTC).');
}
