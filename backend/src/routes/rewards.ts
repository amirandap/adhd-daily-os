import { Router, Request, Response } from 'express';
import {
  TABLES,
  getAllRecords,
  findRecordsByField,
  createRecord,
  updateRecord,
  deleteRecord,
  sumField,
  pool,
  type ActivityLog,
  type ChildStats
} from '../services/database.js';
import type { Reward } from '../types.js';
import { getNowUTC } from '../utils/dateUtils.js';
import { HomeAssistantService } from '../services/homeassistant.service.js';
import { validateBody, validateParams, schemas } from '../middleware/validation.js';
import { requireParentOrg } from '../middleware/auth.js';
import { mapFields, toSnakeCase } from '../utils/mappers.js';
import { isDuplicateKeyError } from '../utils/dbErrors.js';
import { invalidateTableCache } from '../utils/cache.js';
import { strictLimiter } from '../middleware/rateLimiters.js';
import { ERROR_CODES, apiError, internalError } from '../errors.js';
import { getRewardPrerequisiteStatus } from '../services/rewardPrerequisites.js';
import { assertRoutineRewardAccess, isRoutineModeRequest, ROUTINE_MODE_HEADER, RoutineError } from '../services/routine.js';
import { checkUnlockWindows, describeWindowBlock, parseUnlockWindows, validateUnlockWindows } from '../utils/rewardWindows.js';

const router = Router();
// In-memory cooldown map: rewardId:childId → last redeem timestamp (ms)
// Synchronous check prevents the async race where multiple concurrent requests
// all pass the DB SELECT before any of them has done the INSERT.
const redeemCooldownMap = new Map<string, number>();
const COOLDOWN_MS = 5 * 60 * 1000;

// Per-child mutex: serializes redeems of the SAME child (even across different
// rewards) so the balance-check + debit-insert pair below behaves atomically.
// Each entry is a promise chain — callers queue their task after whatever is
// already running for that childId, regardless of whether it succeeded or
// threw, so one failure never wedges the queue for that child.
const childRedeemQueue = new Map<number, Promise<void>>();

function runExclusiveForChild<T>(childId: number, task: () => Promise<T>): Promise<T> {
  const previous = childRedeemQueue.get(childId) ?? Promise.resolve();
  const result = previous.then(task);
  childRedeemQueue.set(childId, result.then(() => undefined, () => undefined));
  return result;
}

// Convert database record to Reward interface (using mappers)
const convertToReward = (record: { id: string; fields: any }): Reward => {
  const reward = mapFields<Reward>(record);
  
  // Helper for extracting first element from arrays (for Link to another record fields)
  const getFirstOrEmpty = (value: string | string[] | undefined): string => {
    if (!value) return '';
    if (Array.isArray(value)) return value[0] || '';
    return value;
  };
  
  // Extract record IDs if they are arrays
  const rewardTypeRecordId = getFirstOrEmpty(reward.rewardTypeId);
  const timeSlotRecordId = getFirstOrEmpty(reward.timeSlotId);
  
  // Parse Home Assistant action if exists
  let homeAssistantAction = undefined;
  if (reward.ha_action) {
    try {
      homeAssistantAction = JSON.parse(reward.ha_action);
    } catch (error) {
      console.error('Error parsing ha_action JSON:', error);
    }
  }
  
  let unlockWindows = null;
  const rawWindows = (record.fields as Record<string, unknown>).unlock_windows;
  if (rawWindows) {
    try {
      unlockWindows = parseUnlockWindows(rawWindows);
    } catch (error) {
      console.error('Error parsing unlock_windows JSON:', error);
    }
  }

  return {
    ...reward,
    unlockWindows,
    rewardTypeId: rewardTypeRecordId,
    timeSlotId: timeSlotRecordId,
    homeAssistantAction
  };
};

// ============================================
// 🪙 DYNAMIC PRICING - REWARDS HISTORY
// (Defined BEFORE /:id routes so the static paths win the routing match)
// ============================================

// GET /api/rewards/price-history - Latest changes across all rewards (parental view)
router.get('/price-history', async (req: Request, res: Response) => {
  try {
    const childId = req.childId!;
    const limit = Math.min(parseInt(String(req.query.limit ?? '50'), 10) || 50, 500);
    const [rows] = await pool.execute(
      `SELECT h.*, r.name AS reward_name, r.emoji AS reward_emoji
       FROM reward_price_history h
       LEFT JOIN rewards r ON r.id = h.reward_id
       WHERE h.child_id = ?
       ORDER BY h.created_at DESC
       LIMIT ?`,
      [childId, limit]
    );
    res.json((rows as any[]).map(row => mapFields<any>({ id: String(row.id), fields: row })));
  } catch (err) {
    internalError(res, 'Error fetching reward price history', err);
  }
});

// GET /api/rewards/:id/price-history - History for a single reward
router.get('/:id/price-history', validateParams(schemas.idParam), async (req: Request, res: Response) => {
  try {
    const childId = req.childId!;
    const { id } = req.params;
    const limit = Math.min(parseInt(String(req.query.limit ?? '30'), 10) || 30, 200);
    const [rows] = await pool.execute(
      `SELECT * FROM reward_price_history
       WHERE reward_id = ? AND child_id = ?
       ORDER BY created_at DESC
       LIMIT ?`,
      [id, childId, limit]
    );
    res.json((rows as any[]).map(row => mapFields<any>({ id: String(row.id), fields: row })));
  } catch (err) {
    internalError(res, 'Error fetching reward price history', err);
  }
});

// GET /api/rewards - Get all rewards (ordenados por precio: mayor a menor)
router.get('/', async (req: Request, res: Response) => {
  try {
    const childId = req.childId!;
    console.log('Fetching rewards from database...');
    const records = await getAllRecords<Reward>(TABLES.REWARDS, {
      sort: [
        { field: 'cost', direction: 'desc' }
      ],
      childId
    });

    const rewards: Reward[] = records.map(convertToReward);

    // Decorate only rewards with configured rules. The server remains authoritative
    // at redemption time; this status is strictly for kid-friendly UI.
    let requirementRows: Array<{reward_id:string}> = [];
    try {
      const [rows] = await pool.execute(
        "SELECT DISTINCT reward_id FROM reward_prerequisites WHERE child_id=? AND enabled=1",
        [childId]
      ) as any[];
      requirementRows = rows as typeof requirementRows;
    } catch (error) {
      if ((error as {code?:string})?.code !== 'ER_NO_SUCH_TABLE') throw error;
      console.warn('[Prerequisites] Migration 010 not installed yet');
    }
    const statuses = await Promise.all(
      requirementRows.map(({reward_id}) =>
        getRewardPrerequisiteStatus(childId, reward_id)
      )
    );
    const statusMap = new Map(statuses.map(status => [status.rewardId, status]));
    console.log('Mapped rewards:', rewards.length);
    res.json(rewards.map(reward => ({
      ...reward,
      prerequisiteStatus: statusMap.get(reward.id) ?? null
    })));
  } catch (error) {
    internalError(res, 'Error fetching rewards from database', error);
  }
});

// GET /api/rewards/:id - Get reward by ID
router.get('/:id', validateParams(schemas.idParam), async (req: Request, res: Response) => {
  try {
    const childId = req.childId!;
    const { id } = req.params;

    const records = await findRecordsByField<Reward>(TABLES.REWARDS, 'id', id, true, childId);

    if (records.length === 0) {
      return apiError(res, 404, ERROR_CODES.REWARD_NOT_FOUND, 'Ese premio no existe.');
    }

    const reward: Reward = convertToReward(records[0]);

    res.json(reward);
  } catch (error) {
    internalError(res, 'Error fetching reward from database', error);
  }
});

// POST /api/rewards - Create new reward
router.post('/', validateBody(schemas.rewardData), async (req: Request, res: Response) => {
  try {
    const childId = req.childId!;
    const { id, name, type, cost, emoji, categoryId, dailyRedeemLimit, weeklyRedeemLimit, globalRedeemLimit, unlockWindows } = req.body;

    const missing = ['id', 'name', 'type', 'emoji'].find(f => !req.body[f])
      ?? (typeof cost !== 'number' ? 'cost' : undefined);
    if (missing) {
      return apiError(res, 400, ERROR_CODES.MISSING_REQUIRED_FIELDS, 'Faltan datos obligatorios del premio.', { field: missing });
    }

    const windowsError = unlockWindows ? validateUnlockWindows(unlockWindows) : null;
    if (windowsError) {
      return apiError(res, 400, ERROR_CODES.MISSING_REQUIRED_FIELDS, windowsError, { field: 'unlockWindows' });
    }

    // Verificar si ya existe
    const existing = await findRecordsByField<Reward>(TABLES.REWARDS, 'id', id, true, childId);
    if (existing.length > 0) {
      return apiError(res, 409, ERROR_CODES.REWARD_ALREADY_EXISTS, 'Ya existe un premio con ese identificador.', { field: 'id' });
    }

    const now = new Date().toISOString();
    
    const dbRecord = toSnakeCase({
      id,
      name,
      rewardTypeId: type,
      timeSlotId: categoryId || 'premios',
      cost,
      emoji,
      dailyRedeemLimit: dailyRedeemLimit ?? null,
      weeklyRedeemLimit: weeklyRedeemLimit ?? null,
      globalRedeemLimit: globalRedeemLimit ?? null,
      unlockWindows: unlockWindows?.length ? JSON.stringify(unlockWindows) : null,
      createdAt: now,
      updatedAt: now
    });
    
    const created = await createRecord<Reward>(TABLES.REWARDS, dbRecord as Partial<Reward>, childId);

    res.status(201).json(convertToReward(created));
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      // id is unique table-wide, not just per-child — this id is already
      // taken by a different child/family.
      return apiError(res, 409, ERROR_CODES.REWARD_ALREADY_EXISTS, 'Ya existe un premio con ese identificador.', { field: 'id' });
    }
    internalError(res, 'Error creating reward in database', error);
  }
});

// PUT /api/rewards/:id - Update reward
router.put('/:id', validateParams(schemas.idParam), validateBody(schemas.rewardData), async (req: Request, res: Response) => {
  try {
    const childId = req.childId!;
    const { id } = req.params;
    const { name, type, cost, emoji, categoryId, haAction, dailyRedeemLimit, weeklyRedeemLimit, globalRedeemLimit, unlockWindows } = req.body;

    const missing = ['name', 'type', 'emoji'].find(f => !req.body[f])
      ?? (typeof cost !== 'number' ? 'cost' : undefined);
    if (missing) {
      return apiError(res, 400, ERROR_CODES.MISSING_REQUIRED_FIELDS, 'Faltan datos obligatorios del premio.', { field: missing });
    }

    const windowsError = unlockWindows ? validateUnlockWindows(unlockWindows) : null;
    if (windowsError) {
      return apiError(res, 400, ERROR_CODES.MISSING_REQUIRED_FIELDS, windowsError, { field: 'unlockWindows' });
    }

    const existing = await findRecordsByField<Reward>(TABLES.REWARDS, 'id', id, true, childId);
    if (existing.length === 0) {
      return apiError(res, 404, ERROR_CODES.REWARD_NOT_FOUND, 'Ese premio no existe.');
    }

    const recordId = existing[0].id;
    const now = new Date().toISOString();

    const dbUpdate = toSnakeCase({
      name,
      rewardTypeId: type,
      timeSlotId: categoryId || 'premios',
      cost,
      emoji,
      ...(haAction !== undefined && { haAction }),
      ...(dailyRedeemLimit !== undefined && { dailyRedeemLimit }),
      ...(weeklyRedeemLimit !== undefined && { weeklyRedeemLimit }),
      ...(globalRedeemLimit !== undefined && { globalRedeemLimit }),
      ...(unlockWindows !== undefined && {
        unlockWindows: unlockWindows?.length ? JSON.stringify(unlockWindows) : null,
      }),
      updatedAt: now
    });

    const updated = await updateRecord<Reward>(TABLES.REWARDS, recordId, dbUpdate as Partial<Reward>, false, childId);

    res.json(convertToReward(updated));
  } catch (error) {
    internalError(res, 'Error updating reward in database', error);
  }
});

// DELETE /api/rewards/:id - Delete reward
router.delete('/:id', validateParams(schemas.idParam), async (req: Request, res: Response) => {
  try {
    const childId = req.childId!;
    const { id } = req.params;

    const existing = await findRecordsByField<Reward>(TABLES.REWARDS, 'id', id, true, childId);
    if (existing.length === 0) {
      return apiError(res, 404, ERROR_CODES.REWARD_NOT_FOUND, 'Ese premio no existe.');
    }

    const recordId = existing[0].id;

    await deleteRecord(TABLES.REWARDS, recordId, childId);

    res.status(204).end();
  } catch (error) {
    internalError(res, 'Error deleting reward from database', error);
  }
});

// GET /api/rewards/:id/prerequisites: applies only to the signed-in child.
router.get('/:id/prerequisites', validateParams(schemas.idParam), async (req: Request, res: Response) => {
  try {
    const childId = req.childId!;
    const rewardId = req.params.id;
    const [rows] = await pool.execute(
      'SELECT id FROM rewards WHERE id=? AND child_id=? LIMIT 1',
      [rewardId, childId]
    ) as any[];
    if (!(rows as any[]).length) {
      return apiError(res, 404, ERROR_CODES.REWARD_NOT_FOUND, 'Ese premio no existe.');
    }
    res.json(await getRewardPrerequisiteStatus(childId, rewardId));
  } catch (error) {
    internalError(res, 'Error fetching reward prerequisites', error);
  }
});

// Parent-only CRUD. Never trust childId from the request body.
async function parentOwnsReward(req: Request, rewardId: string): Promise<boolean> {
  if (!req.childId || !req.organizationId) return false;
  const [rows] = await pool.execute(
    `SELECT r.id FROM rewards r
       JOIN children c ON c.id=r.child_id
      WHERE r.id=? AND r.child_id=? AND c.organization_id=? LIMIT 1`,
    [rewardId, req.childId, req.organizationId]
  ) as any[];
  return (rows as any[]).length > 0;
}

router.get('/:id/prerequisites/config', requireParentOrg, validateParams(schemas.idParam),
  async (req: Request, res: Response) => {
    try {
      if (!(await parentOwnsReward(req, req.params.id))) {
        return apiError(res, 404, ERROR_CODES.REWARD_NOT_FOUND, 'Ese premio no existe.');
      }
      const [rows] = await pool.execute(
        `SELECT p.task_id AS taskId, t.name AS taskName, p.days_of_week AS daysOfWeek,
                p.enabled, p.sort_order AS sortOrder
           FROM reward_prerequisites p
           JOIN tasks t ON t.id=p.task_id AND t.child_id=p.child_id
          WHERE p.child_id=? AND p.reward_id=? ORDER BY p.sort_order,p.id`,
        [req.childId!, req.params.id]
      ) as any[];
      res.json(rows);
    } catch (error) {
      internalError(res, 'Error fetching prerequisites configuration', error);
    }
  }
);

router.put('/:id/prerequisites', requireParentOrg, validateParams(schemas.idParam),
  async (req: Request, res: Response) => {
    try {
      if (!(await parentOwnsReward(req, req.params.id))) {
        return apiError(res, 404, ERROR_CODES.REWARD_NOT_FOUND, 'Ese premio no existe.');
      }
      const { taskId, daysOfWeek, enabled } = req.body ?? {};
      const days = typeof daysOfWeek === 'string'
        ? daysOfWeek.split(',').map((day: string) => Number(day.trim()))
        : [];
      if (typeof taskId !== 'string' || !taskId || taskId.length > 50 ||
          !days.length || days.some((n: number) => !Number.isInteger(n) || n < 1 || n > 7) ||
          new Set(days).size !== days.length || typeof enabled !== 'boolean') {
        return apiError(res, 400, ERROR_CODES.MISSING_REQUIRED_FIELDS,
          'Selecciona una actividad, los días de la semana y su estado.');
      }
      const [tasks] = await pool.execute(
        'SELECT id FROM tasks WHERE id=? AND child_id=? LIMIT 1',
        [taskId, req.childId!]
      ) as any[];
      if (!(tasks as any[]).length) {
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
      res.json({ ok: true, status: await getRewardPrerequisiteStatus(req.childId!, req.params.id) });
    } catch (error) {
      internalError(res, 'Error saving reward prerequisite', error);
    }
  }
);

router.delete('/:id/prerequisites/:taskId', requireParentOrg,
  async (req: Request, res: Response) => {
    try {
      if (!(await parentOwnsReward(req, req.params.id))) {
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

// POST /api/rewards/:id/redeem - Redeem a reward
router.post('/:id/redeem', strictLimiter, validateParams(schemas.idParam), async (req: Request, res: Response) => {
  try {
    const childId = req.childId!;
    const { id: rewardId } = req.params;

    // Deja rastro de cada canje rechazado (ventana horaria, límites, cooldown, saldo…):
    // sin esto un 4xx no aparece en ningún log y no hay forma de saber por qué falló.
    res.on('finish', () => {
      if (res.statusCode < 400 || res.statusCode >= 500) return;
      console.warn(
        `🚫 Canje rechazado: premio=${rewardId} child=${childId} status=${res.statusCode} code=${res.locals.apiErrorCode ?? 'desconocido'}`
      );
    });

    // 1. Get reward info
    const rewardRecords = await findRecordsByField<Reward>(TABLES.REWARDS, 'id', rewardId, true, childId);
    if (rewardRecords.length === 0) {
      return apiError(res, 404, ERROR_CODES.REWARD_NOT_FOUND, 'Ese premio no existe.');
    }

    const rewardFields = rewardRecords[0].fields;
    const cost = rewardFields.cost;
    const rewardName = rewardFields.name;
    const rewardCategoryId = convertToReward(rewardRecords[0]).timeSlotId;
    // 2. Check redeem limits before deducting coins
    // Query raw DB fields (snake_case) since the mapper may not include new columns yet
    const [rawReward] = await pool.execute(
      `SELECT daily_redeem_limit, weekly_redeem_limit, global_redeem_limit, unlock_windows FROM rewards WHERE id = ? AND child_id = ?`,
      [rewardId, childId]
    ) as any[];
    const rawFields = (rawReward as any[])[0] ?? {};
    const dailyLimit: number | null = rawFields.daily_redeem_limit ?? null;
    const weeklyLimit: number | null = rawFields.weekly_redeem_limit ?? null;
    const globalLimit: number | null = rawFields.global_redeem_limit ?? null;

    // Desde /horario el canje obedece el horario lineal; en la vista clásica no aplica.
    const routineMode = isRoutineModeRequest(req.header(ROUTINE_MODE_HEADER));
    await assertRoutineRewardAccess(childId, rewardCategoryId, routineMode);
    // 2a. Ventana horaria de desbloqueo (ej. helado no antes de 2:15 PM).
    // Falla cerrado: si el JSON está corrupto no se deja canjear.
    let windowCheck;
    try {
      windowCheck = checkUnlockWindows(parseUnlockWindows(rawFields.unlock_windows));
    } catch (windowErr) {
      return internalError(res, 'Error evaluating reward unlock windows', windowErr);
    }
    if (!windowCheck.allowed) {
      return apiError(
        res, 403, ERROR_CODES.REWARD_LOCKED_BY_WINDOW,
        describeWindowBlock(windowCheck.applicable),
        { windows: windowCheck.applicable }
      );
    }

    if (dailyLimit !== null) {
      const [dailyRows] = await pool.execute(
        `SELECT COUNT(*) AS cnt FROM activity_log
         WHERE reward_id = ? AND child_id = ? AND type = 'reward'
           AND coins_change < 0
           AND DATE(timestamp) = CURDATE()`,
        [rewardId, childId]
      ) as any[];
      const dailyCount = Number((dailyRows as any[])[0]?.cnt ?? 0);
      if (dailyCount >= dailyLimit) {
        return apiError(
          res, 429, ERROR_CODES.DAILY_LIMIT_REACHED,
          `Ya canjeaste este premio ${dailyLimit} vez hoy. ¡Inténtalo mañana!`,
          { dailyLimit, dailyCount }
        );
      }
    }

    if (weeklyLimit !== null) {
      const [weeklyRows] = await pool.execute(
        `SELECT COUNT(*) AS cnt FROM activity_log
         WHERE reward_id = ? AND child_id = ? AND type = 'reward'
           AND coins_change < 0
           AND timestamp >= DATE_SUB(CURDATE(), INTERVAL 6 DAY)`,
        [rewardId, childId]
      ) as any[];
      const weeklyCount = Number((weeklyRows as any[])[0]?.cnt ?? 0);
      if (weeklyCount >= weeklyLimit) {
        return apiError(
          res, 429, ERROR_CODES.WEEKLY_LIMIT_REACHED,
          `Ya canjeaste este premio ${weeklyLimit} veces esta semana.`,
          { weeklyLimit, weeklyCount }
        );
      }
    }

    if (globalLimit !== null) {
      const [globalRows] = await pool.execute(
        `SELECT COUNT(*) AS cnt FROM activity_log
         WHERE reward_id = ? AND child_id = ? AND type = 'reward'
           AND coins_change < 0`,
        [rewardId, childId]
      ) as any[];
      const globalCount = Number((globalRows as any[])[0]?.cnt ?? 0);
      if (globalCount >= globalLimit) {
        return apiError(
          res, 429, ERROR_CODES.GLOBAL_LIMIT_REACHED,
          'Este premio ya se canjeó el máximo de veces permitidas.',
          { globalLimit, globalCount }
        );
      }
    }

    // 2b. Anti-double-tap cooldown: same reward can't be redeemed within 5 minutes.
    // Read-only check here (no mark yet) — marking the map before we know the
    // redeem will actually proceed would block the child for 5 min on a redeem
    // that failed for insufficient coins. The DB check is the persistent
    // fallback for server restarts (it derives cooldown from the redeem's own
    // activity_log row, so it stays correct without a separate write).
    const cooldownKey = `${rewardId}:${childId}`;
    const lastRedeemMs = redeemCooldownMap.get(cooldownKey) ?? 0;
    if (Date.now() - lastRedeemMs < COOLDOWN_MS) {
      return apiError(
        res, 429, ERROR_CODES.COOLDOWN_ACTIVE,
        '¡Ya canjeaste este premio hace menos de 5 minutos! Espera un poco antes de volver a canjear.',
        { cooldownMinutes: 5 }
      );
    }

    const [cooldownRows] = await pool.execute(
      `SELECT COUNT(*) AS cnt FROM activity_log
       WHERE reward_id = ? AND child_id = ? AND type = 'reward' AND action = 'redeem'
         AND timestamp > NOW() - INTERVAL 5 MINUTE`,
      [rewardId, childId]
    ) as any[];
    const recentRedeems = Number((cooldownRows as any[])[0]?.cnt ?? 0);
    if (recentRedeems > 0) {
      // DB confirms cooldown active (e.g. after server restart); sync map entry
      redeemCooldownMap.set(cooldownKey, Date.now());
      return apiError(
        res, 429, ERROR_CODES.COOLDOWN_ACTIVE,
        '¡Ya canjeaste este premio hace menos de 5 minutos! Espera un poco antes de volver a canjear.',
        { cooldownMinutes: 5 }
      );
    }

    // 3. Get current stats (per-child, multi-tenant)
    const statsRecords = await getAllRecords<ChildStats>(TABLES.CHILD_STATS, { childId });
    const stats = statsRecords[0]?.fields ?? { tasks_completed: 0, current_streak: 0 };

    // Prerequisites cannot be bypassed by paying more coins.
    const requirementStatus = await getRewardPrerequisiteStatus(childId, rewardId);
    if (!requirementStatus.eligible) {
      return apiError(res, 409, ERROR_CODES.REWARD_PREREQUISITES_NOT_MET,
        'Antes de canjear este premio, completa tus actividades pendientes.',
        { missing: requirementStatus.missing });
    }

    // 4. Calculate available coins from activity_log (source of truth) — fast
    // pre-check so an obviously-broke child fails without waiting on the
    // per-child queue below.
    const availableCoins = await sumField(TABLES.ACTIVITY_LOG, 'coins_change', { child_id: childId });

    // 5. Check if user has enough coins
    if (availableCoins < cost) {
      return apiError(
        res, 400, ERROR_CODES.NOT_ENOUGH_COINS,
        `Te faltan ${cost - availableCoins} monedas para este premio.`,
        { required: cost, available: availableCoins }
      );
    }

    // 6-8. Serialize per child: re-verify the balance, execute Home Assistant,
    // mark the cooldown, and record the debit — all inside the same-child
    // mutex. This closes the race where two redeems of DIFFERENT rewards for
    // the same child both pass the balance pre-check above before either has
    // written its debit (the pre-check alone is not atomic with the insert).
    const redeemOutcome = await runExclusiveForChild(childId, async () => {
      await assertRoutineRewardAccess(childId, rewardCategoryId, routineMode);
      // Re-check so a requirement undone during purchase
      // does not authorize Home Assistant or deduct any coins.
      const currentRequirements = await getRewardPrerequisiteStatus(childId, rewardId);
      if (!currentRequirements.eligible) {
        return { committed: false as const, missingRequirements: currentRequirements.missing };
      }
      const balanceAtCommit = await sumField(TABLES.ACTIVITY_LOG, 'coins_change', { child_id: childId });
      if (balanceAtCommit < cost) {
        return { committed: false as const, available: balanceAtCommit };
      }

      // Mark cooldown only now that the redeem is actually going to proceed.
      redeemCooldownMap.set(cooldownKey, Date.now());

      // Execute Home Assistant action if exists.
      // Always try server-side first; browser fallback is only for failed executions.
      let haActionExecuted = false;

      if (rewardFields.ha_action) {
        try {
          const haAction = JSON.parse(rewardFields.ha_action);
          console.log(`🏠 Ejecutando acción de Home Assistant para premio ${rewardName}:`, haAction);
          haActionExecuted = await HomeAssistantService.executeAction(haAction);

          if (haActionExecuted) {
            console.log(`✅ Acción de Home Assistant ejecutada exitosamente`);
          } else {
            console.warn(`⚠️  Acción de Home Assistant falló, pero continuando con redención`);
          }
        } catch (error) {
          console.error('❌ Error parseando o ejecutando ha_action:', error);
        }
      }

      const now = getNowUTC();

      // Create activity log entry for reward redemption
      const activityData = toSnakeCase({
        type: 'reward',
        action: 'redeem',
        rewardId,
        rewardName,
        coinsChange: -cost,
        timestamp: now,
        createdAt: now
      });

      await createRecord<ActivityLog>(TABLES.ACTIVITY_LOG, activityData, childId);

      return {
        committed: true as const,
        haActionExecuted,
        coinsRemaining: balanceAtCommit - cost
      };
    });

    if (!redeemOutcome.committed) {
      if ('missingRequirements' in redeemOutcome) {
        return apiError(res, 409, ERROR_CODES.REWARD_PREREQUISITES_NOT_MET,
          'Antes de canjear este premio, completa tus actividades pendientes.',
          { missing: redeemOutcome.missingRequirements });
      }
      return apiError(
        res, 400, ERROR_CODES.NOT_ENOUGH_COINS,
        `Te faltan ${cost - redeemOutcome.available} monedas para este premio.`,
        { required: cost, available: redeemOutcome.available }
      );
    }

    const { haActionExecuted, coinsRemaining } = redeemOutcome;

    // ── Spike de precio ×1.5 por canje — APAGADO por defecto ────────────────
    //
    // Encarecía el premio en el acto para frenar el binge, y el cron nocturno
    // hacía el ÷1.5 inverso. La dirección era correcta como control de
    // saciación, pero deja el precio impredecible: un premio que subió a la
    // mañana sigue caro el resto del día sin que la niña vea cuándo baja, y
    // sin poder anticipar cuánto cuesta algo antes de decidir hacerlo.
    //
    // El control de saciación pasó a los límites explícitos de canje
    // (daily/weekly/global, chequeados arriba) y al cooldown de 5 minutos:
    // ambos son reglas legibles y no distorsionan el precio.
    //
    // Se conserva detrás del flag `rewards_enabled` para poder reactivarlo.
    // FALLA CERRADO: si la columna no existe (migración 008 sin correr) o la
    // consulta falla, NO se aplica el spike.
    try {
      const REDEEM_MULTIPLIER = 1.5;
      const MAX_MULTIPLIER    = 3.0;   // cap at 3× base_cost

      const [priceRows] = await pool.execute(
        `SELECT r.cost, r.base_cost, COALESCE(c.rewards_enabled, 0) AS pricing_enabled
           FROM rewards r
           LEFT JOIN dynamic_pricing_config c
             ON c.child_id = r.child_id AND c.enabled = 1
          WHERE r.id = ? AND r.child_id = ?`,
        [rewardId, childId]
      ) as any[];
      const pr = (priceRows as any[])[0];

      if (pr && Number(pr.pricing_enabled) === 1 && Number(pr.base_cost) > 0) {
        const oldCost = Number(pr.cost);
        const baseCost = Number(pr.base_cost);
        const newCost  = Math.min(
          Math.round(oldCost * REDEEM_MULTIPLIER),
          Math.round(baseCost * MAX_MULTIPLIER)
        );

        if (newCost !== oldCost) {
          await pool.execute(
            `UPDATE rewards SET cost = ?, price_trend = 'up', last_price_change = NOW() WHERE id = ? AND child_id = ?`,
            [newCost, rewardId, childId]
          );
          // Audit trail
          await pool.execute(
            `INSERT INTO reward_price_history
               (reward_id, child_id, old_cost, new_cost, reason, delta)
             VALUES (?, ?, ?, ?, 'high_redemption', ?)`,
            [rewardId, childId, oldCost, newCost,
             ((newCost - oldCost) / oldCost).toFixed(4)]
          );
        }
      }
    } catch (priceErr) {
      // Non-fatal — redemption already recorded, just log
      console.warn(`[RewardPricing] Could not apply spike for ${rewardId}:`, priceErr);
    }
    // ─────────────────────────────────────────────────────────────────────────

    res.json({
      coinsSpent: cost,
      coinsRemaining,
      tasksCompleted: stats.tasks_completed || 0,
      currentStreak: stats.current_streak || 0,
      homeAssistant: {
        executed: haActionExecuted,
        // Coins were already deducted but the physical/HA reward action did
        // not fire, so a human needs to activate it.
        requiresManualActivation: !!rewardFields.ha_action && !haActionExecuted
      }
    });
  } catch (error) {
    if (error instanceof RoutineError) {
      res.locals.apiErrorCode = error.code;
      return res.status(error.status).json({ code: error.code, error: error.code.toLowerCase(), message: error.message });
    }
    internalError(res, 'Error redeeming reward', error);
  }
});

/**
 * POST /api/rewards/redemptions/:activityLogId/unclaim
 *
 * Revierte un canje accidental. Solo padres (requireParentOrg) — un niño no
 * puede devolverse su propio premio. Borra la fila de `activity_log`: como el
 * balance es SUM(coins_change), eso ya devuelve las monedas y restaura los
 * contadores de límite diario/semanal/global (derivados de esa misma tabla).
 *
 * Si ese canje disparó el spike de precio dinámico (×1.5) Y nadie volvió a
 * canjear el mismo premio desde entonces (el `cost` actual sigue siendo
 * exactamente ese spike), también se revierte `rewards.cost`. Si hubo canjes
 * posteriores, no se toca el precio — reconstruir la cadena sería impreciso;
 * solo se refunden las monedas.
 */
router.post(
  '/redemptions/:activityLogId/unclaim',
  requireParentOrg,
  validateParams(schemas.activityLogIdParam),
  async (req: Request, res: Response) => {
    try {
      const childId = req.childId!;
      const activityLogId = Number(req.params.activityLogId);

      const [rows] = await pool.execute(
        `SELECT id, reward_id, reward_name, coins_change, timestamp
           FROM activity_log
          WHERE id = ? AND child_id = ? AND type = 'reward' AND action = 'redeem'`,
        [activityLogId, childId]
      ) as any[];
      const redemption = (rows as any[])[0];
      if (!redemption) {
        return apiError(
          res, 404, ERROR_CODES.REDEMPTION_NOT_FOUND,
          'No se encontró ese canje (puede que ya haya sido devuelto).'
        );
      }

      const connection = await pool.getConnection();
      let priceReverted = false;
      try {
        await connection.beginTransaction();

        const [delResult] = await connection.execute(
          `DELETE FROM activity_log WHERE id = ? AND child_id = ? AND type = 'reward' AND action = 'redeem'`,
          [activityLogId, childId]
        ) as any[];
        if ((delResult as any).affectedRows !== 1) {
          throw new Error('La fila de canje desapareció antes de poder revertirla.');
        }

        const [histRows] = await connection.execute(
          `SELECT id, old_cost, new_cost FROM reward_price_history
            WHERE reward_id = ? AND child_id = ? AND reason = 'high_redemption'
              AND created_at BETWEEN ? AND DATE_ADD(?, INTERVAL 10 SECOND)
            ORDER BY created_at DESC LIMIT 1`,
          [redemption.reward_id, childId, redemption.timestamp, redemption.timestamp]
        ) as any[];
        const hist = (histRows as any[])[0];

        if (hist) {
          const [curRows] = await connection.execute(
            `SELECT cost FROM rewards WHERE id = ? AND child_id = ?`,
            [redemption.reward_id, childId]
          ) as any[];
          const currentCost = Number((curRows as any[])[0]?.cost);
          if (currentCost === Number(hist.new_cost)) {
            await connection.execute(
              `UPDATE rewards SET cost = ?, price_trend = 'down', last_price_change = NOW() WHERE id = ? AND child_id = ?`,
              [hist.old_cost, redemption.reward_id, childId]
            );
            await connection.execute(`DELETE FROM reward_price_history WHERE id = ?`, [hist.id]);
            priceReverted = true;
          }
        }

        await connection.commit();
      } catch (txErr) {
        await connection.rollback();
        throw txErr;
      } finally {
        connection.release();
      }

      invalidateTableCache(TABLES.ACTIVITY_LOG);
      invalidateTableCache(TABLES.REWARDS);

      const coinsRefunded = -Number(redemption.coins_change);
      res.json({
        message: `Se devolvió "${redemption.reward_name}".`,
        rewardName: redemption.reward_name,
        coinsRefunded,
        priceReverted
      });
    } catch (error) {
      internalError(res, 'Error unclaiming reward redemption', error);
    }
  }
);

export default router;
