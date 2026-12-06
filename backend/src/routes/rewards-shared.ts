import type { Request } from 'express';
import type { RowDataPacket } from 'mysql2';
import { pool } from '../services/database.js';
import type { Reward } from '../types.js';
import { rowToApi } from '../utils/mappers.js';
import { parseUnlockWindows } from '../utils/rewardWindows.js';
import { logger } from '../utils/logger.js';

// In-memory cooldown map: rewardId:childId → last redeem timestamp (ms)
// Se lee y se marca SOLO dentro de la sección exclusiva por niño (cola en memoria
// + transacción con children FOR UPDATE), así dos canjes concurrentes no se cuelan.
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

// El mutex por niño y el lock de BD viven en services/childBalance.ts.
export { runExclusiveForChild } from '../services/childBalance.js';

/** Fila de `rewards` (SELECT *). Tabla multi-tenant: toda lectura/escritura filtra por `child_id`. */
export type RewardRow = RowDataPacket & Record<string, unknown> & { id: string };

/** Premio del niño o `undefined` (nunca cruza de niño: `child_id = ?` siempre). */
export async function findReward(rewardId: string, childId: number): Promise<RewardRow | undefined> {
  const [rows] = await pool.execute<RewardRow[]>(
    'SELECT * FROM rewards WHERE id = ? AND child_id = ?',
    [rewardId, childId]
  );
  return rows[0];
}

// Convert database row to Reward interface (using mappers)
export const convertToReward = (row: RewardRow): Reward => {
  // `Reward` es una interfaz sin index signature; `rowToApi` devuelve un record plano.
  const rawFields: Record<string, unknown> = row;
  const reward = rowToApi<Reward>(row);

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
