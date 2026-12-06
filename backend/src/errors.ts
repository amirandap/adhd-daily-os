import type { Response } from 'express';

import { logger } from './utils/logger.js';
/**
 * Catálogo CERRADO de códigos de error de la API.
 *
 * Un código es un identificador estable para el cliente; el `message` es el
 * texto en español que ve el usuario y puede reescribirse sin romper a nadie.
 * Nunca ramificar la UI por el texto del mensaje — siempre por el código.
 */
export const ERROR_CODES = {
  // Genéricos / validación
  INTERNAL_ERROR: 'INTERNAL_ERROR',
  MISSING_REQUIRED_FIELDS: 'MISSING_REQUIRED_FIELDS',
  INVALID_DATE_FORMAT: 'INVALID_DATE_FORMAT',

  // Monedas / saldo
  NOT_ENOUGH_COINS: 'NOT_ENOUGH_COINS',
  INSUFFICIENT_BALANCE: 'INSUFFICIENT_BALANCE',

  // Rewards
  REWARD_NOT_FOUND: 'REWARD_NOT_FOUND',
  REWARD_ALREADY_EXISTS: 'REWARD_ALREADY_EXISTS',
  REWARD_PREREQUISITES_NOT_MET: 'REWARD_PREREQUISITES_NOT_MET',
  DAILY_LIMIT_REACHED: 'DAILY_LIMIT_REACHED',
  WEEKLY_LIMIT_REACHED: 'WEEKLY_LIMIT_REACHED',
  GLOBAL_LIMIT_REACHED: 'GLOBAL_LIMIT_REACHED',
  COOLDOWN_ACTIVE: 'COOLDOWN_ACTIVE',
  REWARD_LOCKED_BY_WINDOW: 'REWARD_LOCKED_BY_WINDOW',
  REDEMPTION_NOT_FOUND: 'REDEMPTION_NOT_FOUND',
  REDEMPTION_UNDO_EXPIRED: 'REDEMPTION_UNDO_EXPIRED',
  REDEMPTION_NOT_UNDOABLE: 'REDEMPTION_NOT_UNDOABLE',

  // Punishments
  PUNISHMENT_NOT_FOUND: 'PUNISHMENT_NOT_FOUND',
  PUNISHMENT_ALREADY_EXISTS: 'PUNISHMENT_ALREADY_EXISTS',

  // Tasks / progress
  TASK_NOT_FOUND: 'TASK_NOT_FOUND',
  TASK_NOT_APPLICABLE_TODAY: 'TASK_NOT_APPLICABLE_TODAY',

  // Roulette
  ROULETTE_NOT_SPUN: 'ROULETTE_NOT_SPUN',
  ROULETTE_TASK_MISMATCH: 'ROULETTE_TASK_MISMATCH',
  ROULETTE_ALREADY_COMPLETED: 'ROULETTE_ALREADY_COMPLETED',
  NO_INCENTIVE_TASKS_AVAILABLE: 'NO_INCENTIVE_TASKS_AVAILABLE',

  // Categories
  CATEGORY_NOT_FOUND: 'CATEGORY_NOT_FOUND',
  INVALID_CATEGORY_TYPE: 'INVALID_CATEGORY_TYPE',

  // Family
  FAMILY_NOT_FOUND: 'FAMILY_NOT_FOUND',
  CHILD_NOT_FOUND: 'CHILD_NOT_FOUND',
  CHILD_LIMIT_REACHED: 'CHILD_LIMIT_REACHED',
  PIN_CONFLICT: 'PIN_CONFLICT',
} as const;

export type ErrorCode = (typeof ERROR_CODES)[keyof typeof ERROR_CODES];

export interface ApiErrorBody {
  /** @deprecated Usar `code`. Se mantiene en minúscula por compatibilidad. */
  error: string;
  code: ErrorCode;
  message: string;
  details?: Record<string, unknown>;
  [extra: string]: unknown;
}

/**
 * Responde con la forma unificada `{ code, message, details? }`.
 *
 * Dos campos son transicionales y se eliminan cuando el frontend deje de
 * depender de ellos:
 *   - `error`: el código en minúscula. El cliente viejo lo lee como código.
 *   - los campos de `details` repetidos en el nivel superior. `ApiError` del
 *     frontend arma `details` con el resto del objeto, así que un `details`
 *     sólo anidado quedaría en `error.details.details`.
 */
export function apiError(
  res: Response,
  status: number,
  code: ErrorCode,
  message: string,
  details?: Record<string, unknown>
): Response {
  const body: ApiErrorBody = {
    error: code.toLowerCase(),
    code,
    message,
    ...(details ?? {}),
    ...(details ? { details } : {}),
  };
  res.locals.apiErrorCode = code;
  return res.status(status).json(body);
}

/** 500 genérico: loguea el error real y devuelve un mensaje neutro. */
export function internalError(res: Response, context: string, err: unknown): Response {
  logger.error(`${context}:`, err);
  return apiError(res, 500, ERROR_CODES.INTERNAL_ERROR, 'Ocurrió un error inesperado. Inténtalo de nuevo.');
}
