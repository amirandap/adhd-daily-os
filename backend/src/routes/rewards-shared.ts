import type { Request } from 'express';
import type { RowDataPacket } from 'mysql2';
import { pool, type DatabaseRecord } from '../services/database.js';
import type { Reward } from '../types.js';
import { mapFields } from '../utils/mappers.js';
import { parseUnlockWindows } from '../utils/rewardWindows.js';
import { logger } from '../utils/logger.js';

// In-memory cooldown map: rewardId:childId → last redeem timestamp (ms)
// Synchronous check prevents the async race where multiple concurrent requests
// all pass the DB SELECT before any of them has done the INSERT.
export const redeemCooldownMap = new Map<string, number>();
export const COOLDOWN_MS = 5 * 60 * 1000;

/**
 * Ventana de gracia (segundos) tras un canje durante la cual la niña puede
 * deshacerlo ella misma (heurística H3: control y libertad). El servidor es la
 * autoridad: el cliente solo muestra la cuenta regresiva con este valor.
 */
export const UNDO_WINDOW_SECONDS = 30;

/** Valor de `activity_log.action` para la fila de auditoría de un canje deshecho. */
export const UNDO_AUDIT_ACTION = 'undo_redeem';

// Per-child mutex: serializes redeems of the SAME child (even across different
// rewards) so the balance-check + debit-insert pair below behaves atomically.
// Each entry is a promise chain — callers queue their task after whatever is
// already running for that childId, regardless of whether it succeeded or
// threw, so one failure never wedges the queue for that child.
const childRedeemQueue = new Map<number, Promise<void>>();

export function runExclusiveForChild<T>(childId: number, task: () => Promise<T>): Promise<T> {
  const previous = childRedeemQueue.get(childId) ?? Promise.resolve();
  const result = previous.then(task);
  childRedeemQueue.set(childId, result.then(() => undefined, () => undefined));
  return result;
}

// Convert database record to Reward interface (using mappers)
export const convertToReward = (record: DatabaseRecord<Reward>): Reward => {
  // `Reward` es una interfaz sin index signature; `mapFields` espera un record plano.
  const rawFields = record.fields as unknown as Record<string, unknown>;
  const reward = mapFields<Reward>({ id: record.id, fields: rawFields });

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
      logger.error('Error parsing ha_action JSON:', error);
    }
  }

  let unlockWindows = null;
  const rawWindows = rawFields.unlock_windows;
  if (rawWindows) {
    try {
      unlockWindows = parseUnlockWindows(rawWindows);
    } catch (error) {
      logger.error('Error parsing unlock_windows JSON:', error);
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

/** Fila de `SELECT id ...` (existencia de premio/tarea). */
export interface IdRow extends RowDataPacket {
  id: string;
}

// Parent-only CRUD. Never trust childId from the request body.
export async function parentOwnsReward(req: Request, rewardId: string): Promise<boolean> {
  if (!req.childId || !req.organizationId) return false;
  const [rows] = await pool.execute<IdRow[]>(
    `SELECT r.id FROM rewards r
       JOIN children c ON c.id=r.child_id
      WHERE r.id=? AND r.child_id=? AND c.organization_id=? LIMIT 1`,
    [rewardId, req.childId, req.organizationId]
  );
  return rows.length > 0;
}
