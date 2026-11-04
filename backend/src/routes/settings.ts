/**
 * GET   /api/settings                — flat org/child-scoped settings object
 * PATCH /api/settings                — partial write, each key to its own table
 * GET   /api/settings/task-deadline  — child-readable read of the deadline flag
 * GET   /api/settings/pricing        — config + task/reward price history
 * POST  /api/settings/pricing/run    — manual trigger of the pricing cron
 *
 * Config used to live as a sub-resource of tasks/stages/monitoring; it is
 * neither a task nor a stage nor a monitoring metric, so it lives here.
 */

import { Router, Request, Response } from 'express';
import cron from 'node-cron';
import { pool } from '../services/mysql.js';
import { mapFields } from '../utils/mappers.js';
import { buildUpdateSet } from '../utils/sqlUpdateBuilder.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { requireParentOrg } from '../middleware/auth.js';
import { getWhatsappEnabledForOrg, setWhatsappEnabledForOrg } from '../services/scheduler.js';
import { HomeAssistantService, type HaNetworkMode } from '../services/homeassistant.service.js';
import {
  runDailyAdjustmentForAllChildren,
  reloadDynamicPricingScheduler,
} from '../jobs/dailyPriceAdjustment.js';

import { logger } from '../utils/logger.js';
const router = Router();

const PRICING_FIELDS: Record<string, string> = {
  enabled: 'enabled',
  rewardsEnabled: 'rewards_enabled',
  lookbackDays: 'lookback_days',
  weightCompletion: 'weight_completion',
  weightDifficulty: 'weight_difficulty',
  weightRedemption: 'weight_redemption',
  completionThresholdLow: 'completion_threshold_low',
  completionThresholdHigh: 'completion_threshold_high',
  rewardThresholdLow: 'reward_threshold_low',
  rewardThresholdHigh: 'reward_threshold_high',
  minMultiplier: 'min_multiplier',
  maxMultiplier: 'max_multiplier',
  maxDailyChange: 'max_daily_change',
  cooldownDays: 'cooldown_days',
  cooldownStrength: 'cooldown_strength',
  idleBoostAfterDays: 'idle_boost_after_days',
  idleBoostStrength: 'idle_boost_strength',
  cronExpression: 'cron_expression',
  cronTimezone: 'cron_timezone',
};

const HA_NETWORK_MODES: HaNetworkMode[] = ['internal', 'external', 'auto'];

const readPricingConfig = async (childId: number) => {
  const [rows] = await pool.execute(
    `SELECT * FROM dynamic_pricing_config WHERE child_id = ?`,
    [childId]
  );
  const row = (rows as any[])[0];
  return row ? mapFields<any>({ id: String(row.id), fields: row }) : null;
};

const readEnforceTaskDeadline = async (childId: number): Promise<boolean> => {
  const [rows] = await pool.execute(
    `SELECT enforce_task_deadline FROM task_settings WHERE child_id = ?`,
    [childId]
  );
  return !!(rows as any[])[0]?.enforce_task_deadline;
};

const RESCROLL_DEFAULT_SECONDS = 60;
const RESCROLL_MIN_SECONDS = 10;
const RESCROLL_MAX_SECONDS = 3600;

const readTimelineRescrollSeconds = async (childId: number): Promise<number> => {
  const [rows] = await pool.execute(
    `SELECT timeline_rescroll_seconds FROM task_settings WHERE child_id = ?`,
    [childId]
  );
  return (rows as any[])[0]?.timeline_rescroll_seconds ?? RESCROLL_DEFAULT_SECONDS;
};

const clampLimit = (raw: unknown, fallback: number, max: number): number =>
  Math.min(parseInt(String(raw ?? fallback), 10) || fallback, max);

// GET /api/settings/task-deadline
// Sigue bajo requireChild (no requireParentOrg): TaskProvider lo lee en CADA
// carga de página, incluida la vista de la niña. Un 401 aquí dispara
// chichi:auth-expired en el cliente, que borra el token y la saca al login.
// Es solo lectura de un flag; las escrituras sí exigen sesión de padre.
router.get('/task-deadline', asyncHandler(async (req: Request, res: Response) => {
  res.json({ enforceTaskDeadline: await readEnforceTaskDeadline(req.childId!) });
}));

// GET /api/settings/pricing - Config + historial de tareas y rewards en una sola respuesta
// Público como task-deadline: el timeline (vista de la niña / iframe de HA) lo lee sin ser padre
router.get('/timeline-rescroll', asyncHandler(async (req: Request, res: Response) => {
  res.json({ timelineRescrollSeconds: await readTimelineRescrollSeconds(req.childId!) });
}));

router.get('/pricing', requireParentOrg, asyncHandler(async (req: Request, res: Response) => {
  const childId = req.childId!;
  const limit = clampLimit(req.query.historyLimit, 50, 500);

  const [config, [taskRows], [rewardRows]] = await Promise.all([
    readPricingConfig(childId),
    pool.execute(
      `SELECT h.*, t.name AS task_name, t.emoji AS task_emoji
       FROM task_price_history h
       LEFT JOIN tasks t ON t.id = h.task_id
       WHERE h.child_id = ?
       ORDER BY h.applied_at DESC
       LIMIT ?`,
      [childId, limit]
    ),
    pool.execute(
      `SELECT h.*, r.name AS reward_name, r.emoji AS reward_emoji
       FROM reward_price_history h
       LEFT JOIN rewards r ON r.id = h.reward_id
       WHERE h.child_id = ?
       ORDER BY h.applied_at DESC
       LIMIT ?`,
      [childId, limit]
    ),
  ]);

  res.json({
    config,
    taskHistory: (taskRows as any[]).map(r => mapFields<any>({ id: String(r.id), fields: r })),
    rewardHistory: (rewardRows as any[]).map(r => mapFields<any>({ id: String(r.id), fields: r })),
  });
}));

// POST /api/settings/pricing/run - Manual trigger (parental dashboard)
router.post('/pricing/run', requireParentOrg, asyncHandler(async (_req: Request, res: Response) => {
  await runDailyAdjustmentForAllChildren();
  res.json({ message: 'Dynamic pricing run completed' });
}));

// GET /api/settings - Todo lo configurable del hogar en un objeto plano
router.get('/', requireParentOrg, asyncHandler(async (req: Request, res: Response) => {
  const childId = req.childId!;
  const [whatsappEnabled, haNetworkMode, enforceTaskDeadline, timelineRescrollSeconds, pricing] = await Promise.all([
    getWhatsappEnabledForOrg(req.organizationId!),
    HomeAssistantService.getNetworkMode(),
    readEnforceTaskDeadline(childId),
    readTimelineRescrollSeconds(childId),
    readPricingConfig(childId),
  ]);

  res.json({ whatsappEnabled, haNetworkMode, enforceTaskDeadline, timelineRescrollSeconds, pricing });
}));

// PATCH /api/settings - Solo escribe las claves presentes en el body
router.patch('/', requireParentOrg, asyncHandler(async (req: Request, res: Response) => {
  const childId = req.childId!;
  const { whatsappEnabled, haNetworkMode, enforceTaskDeadline, timelineRescrollSeconds, pricing } = req.body as {
    whatsappEnabled?: boolean;
    haNetworkMode?: HaNetworkMode;
    enforceTaskDeadline?: boolean;
    timelineRescrollSeconds?: number;
    pricing?: Record<string, unknown>;
  };

  if (whatsappEnabled !== undefined && typeof whatsappEnabled !== 'boolean') {
    res.status(400).json({ error: 'whatsappEnabled debe ser boolean' });
    return;
  }
  if (haNetworkMode !== undefined && !HA_NETWORK_MODES.includes(haNetworkMode)) {
    res.status(400).json({ error: 'haNetworkMode must be: internal | external | auto' });
    return;
  }
  if (enforceTaskDeadline !== undefined && typeof enforceTaskDeadline !== 'boolean') {
    res.status(400).json({ error: 'enforceTaskDeadline debe ser boolean' });
    return;
  }
  if (timelineRescrollSeconds !== undefined
      && (!Number.isInteger(timelineRescrollSeconds)
          || timelineRescrollSeconds < RESCROLL_MIN_SECONDS
          || timelineRescrollSeconds > RESCROLL_MAX_SECONDS)) {
    res.status(400).json({
      error: `timelineRescrollSeconds debe ser un entero entre ${RESCROLL_MIN_SECONDS} y ${RESCROLL_MAX_SECONDS}`,
    });
    return;
  }

  let pricingUpdate: { sets: string[]; vals: unknown[] } | null = null;
  if (pricing !== undefined) {
    if (pricing.cronExpression !== undefined && !cron.validate(String(pricing.cronExpression))) {
      res.status(400).json({ error: `Invalid cron expression: "${pricing.cronExpression}"` });
      return;
    }
    const { sets, vals } = buildUpdateSet(pricing, PRICING_FIELDS);
    if (sets.length === 0) {
      res.status(400).json({ error: 'No valid fields to update' });
      return;
    }
    pricingUpdate = { sets, vals };
  }

  if (whatsappEnabled === undefined && haNetworkMode === undefined
      && enforceTaskDeadline === undefined && timelineRescrollSeconds === undefined
      && pricingUpdate === null) {
    res.status(400).json({ error: 'No valid fields to update' });
    return;
  }

  if (whatsappEnabled !== undefined) {
    await setWhatsappEnabledForOrg(req.organizationId!, whatsappEnabled);
  }
  if (haNetworkMode !== undefined) {
    await HomeAssistantService.setNetworkMode(haNetworkMode);
  }
  if (enforceTaskDeadline !== undefined) {
    await pool.execute(
      `INSERT INTO task_settings (child_id, enforce_task_deadline) VALUES (?, ?)
       ON DUPLICATE KEY UPDATE enforce_task_deadline = VALUES(enforce_task_deadline)`,
      [childId, enforceTaskDeadline]
    );
  }
  if (timelineRescrollSeconds !== undefined) {
    await pool.execute(
      `INSERT INTO task_settings (child_id, timeline_rescroll_seconds) VALUES (?, ?)
       ON DUPLICATE KEY UPDATE timeline_rescroll_seconds = VALUES(timeline_rescroll_seconds)`,
      [childId, timelineRescrollSeconds]
    );
  }
  if (pricingUpdate) {
    await pool.execute(
      `UPDATE dynamic_pricing_config SET ${pricingUpdate.sets.join(', ')} WHERE child_id = ?`,
      [...pricingUpdate.vals, childId]
    );
    reloadDynamicPricingScheduler().catch(err =>
      logger.error('[DynamicPricing] reload failed:', err)
    );
  }

  const [nextWhatsapp, nextHaMode, nextDeadline, nextRescroll, nextPricing] = await Promise.all([
    getWhatsappEnabledForOrg(req.organizationId!),
    HomeAssistantService.getNetworkMode(),
    readEnforceTaskDeadline(childId),
    readTimelineRescrollSeconds(childId),
    readPricingConfig(childId),
  ]);

  res.json({
    whatsappEnabled: nextWhatsapp,
    haNetworkMode: nextHaMode,
    enforceTaskDeadline: nextDeadline,
    timelineRescrollSeconds: nextRescroll,
    pricing: nextPricing,
  });
}));

export default router;
