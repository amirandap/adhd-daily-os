/**
 * Bonus por constancia — capa con I/O.
 *
 * La aritmética (ratio, escalones, monotonía) vive en `consistency.ts`, que es
 * puro. Acá van las consultas y la escritura del bonus en `activity_log`.
 *
 * ── Por qué todo falla cerrado ────────────────────────────────────────────
 * El bonus se escribe con `action = 'consistency_bonus'`, un valor que sólo
 * existe en el ENUM después de correr `008_consistency_model.sql`. Con MySQL
 * en modo NO estricto —como está el servidor— un INSERT con un valor fuera
 * del ENUM no falla: guarda `action = ''` en silencio. Es exactamente el bug
 * que documenta `fix_activity_log_action_enum_missing_apply.sql`, donde cada
 * castigo aplicado quedó con una fila corrupta durante meses.
 *
 * Por eso: ante cualquier error o config ausente, NO se paga el bonus. Perder
 * un bonus es recuperable; corromper el registro de monedas no.
 */

import type { RowDataPacket } from 'mysql2';
import { getInapplicableTaskIds } from './taskApplicability.js';
import { pool } from './database.js';
import { routineLocalDay } from './routine.js';
import { TZ, localDate } from '../utils/tz.js';
import {
  CONSISTENCY_WINDOW_DAYS,
  consistencyBonus,
} from './consistency.js';
import {
  isScheduledOn,
  toISODate,
  windowDates,
} from '../utils/schedule.js';

import { logger } from '../utils/logger.js';
/** Debajo de este ratio, la tarea aparece marcada en el panel de papá. */
export const NEEDS_ATTENTION_RATIO = 0.3;

export interface ConsistencySettings {
  enabled: boolean;
  windowDays: number;
}

export interface AwardResult {
  bonusCoins: number;
  ratio: number;
  label: string | null;
}

const DISABLED: ConsistencySettings = {
  enabled: false,
  windowDays: CONSISTENCY_WINDOW_DAYS,
};

/**
 * Config del bonus para un niño. Devuelve `enabled: false` ante cualquier
 * problema: columna inexistente, sin fila de config, o DB caída.
 */
export async function loadConsistencySettings(childId: number): Promise<ConsistencySettings> {
  try {
    const [rows] = await pool.execute<RowDataPacket[]>(
      `SELECT consistency_bonus_enabled, consistency_window_days
         FROM dynamic_pricing_config
        WHERE child_id = ? AND enabled = 1
        LIMIT 1`,
      [childId]
    );

    const row = rows[0];
    if (!row) return DISABLED;

    const windowDays = Number(row.consistency_window_days);

    return {
      enabled: Number(row.consistency_bonus_enabled) === 1,
      windowDays: Number.isFinite(windowDays) && windowDays > 0
        ? windowDays
        : CONSISTENCY_WINDOW_DAYS,
    };
  } catch (err) {
    logger.warn('[Consistency] No pude leer la config, bonus desactivado:', err);
    return DISABLED;
  }
}

/** Zona horaria del niño (horario de rutina); Santo Domingo si no hay horario. */
async function loadTimeZone(childId: number): Promise<string> {
  try {
    const [rows] = await pool.execute<RowDataPacket[]>(
      'SELECT time_zone FROM routine_schedules WHERE child_id = ?',
      [childId]
    );
    return rows[0]?.time_zone ? String(rows[0].time_zone) : TZ;
  } catch {
    return TZ; // tabla ausente (migración 012) u otro fallo: zona por defecto
  }
}

/** 'YYYY-MM-DD HH:MM:SS' (UTC, como se guarda en la BD) → Date. */
const fromSqlUtc = (value: unknown): Date =>
  value instanceof Date ? value : new Date(`${String(value).replace(' ', 'T')}Z`);

/**
 * Días LOCALES DISTINTOS, anteriores a hoy, en que la tarea se completó dentro
 * de la ventana.
 *
 * Excluye hoy a propósito: el caller suma 1 por el día de hoy, que acaba de
 * completarse — así el conteo no depende de que la fila ya esté visible.
 *
 * "Día" = día local del niño (ventana `[startUtc, endUtc)` de `routineLocalDay`),
 * no `DATE(timestamp)`/`CURDATE()` de la BD: en UTC éstos ruedan a las 20:00
 * hora de Santo Domingo, y una completación nocturna se contaba en el día
 * equivocado (y el bonus se perdía).
 */
async function countPriorCompletedDays(
  childId: number,
  taskId: string,
  windowDays: number,
  timeZone: string,
  now: Date
): Promise<number> {
  const today = routineLocalDay(now, timeZone);
  // La ventana son `windowDays` días locales terminando hoy: hoy + (windowDays - 1) previos.
  const firstDay = routineLocalDay(new Date(now.getTime() - (windowDays - 1) * 86_400_000), timeZone);
  const [rows] = await pool.execute<RowDataPacket[]>(
    `SELECT DATE_FORMAT(timestamp, '%Y-%m-%d %H:%i:%s') AS ts
       FROM activity_log
      WHERE child_id = ?
        AND task_id = ?
        AND type = 'task'
        AND action = 'complete'
        AND timestamp >= ?
        AND timestamp < ?`,
    [childId, taskId, firstDay.startUtc, today.startUtc]
  );

  return new Set(rows.map(row => localDate(fromSqlUtc(row.ts), timeZone))).size;
}

/** ¿Ya se pagó el bonus de esta tarea hoy (día local)? Evita cobrar dos veces al recompletar. */
async function bonusAlreadyPaidToday(childId: number, taskId: string, day: { startUtc: string; endUtc: string }): Promise<boolean> {
  const [rows] = await pool.execute<RowDataPacket[]>(
    `SELECT COUNT(*) AS ya_pagado
       FROM activity_log
      WHERE child_id = ?
        AND task_id = ?
        AND action = 'consistency_bonus'
        AND timestamp >= ? AND timestamp < ?`,
    [childId, taskId, day.startUtc, day.endUtc]
  );

  return Number(rows[0]?.ya_pagado ?? 0) > 0;
}

/**
 * Paga el bonus por constancia de una tarea recién completada.
 *
 * Se escribe como una fila PROPIA de `activity_log` (no sumado a la fila de
 * la tarea) por dos razones:
 *   · El timeline lo muestra como evento aparte — la niña ve POR QUÉ ganó el
 *     extra, en vez de un número inflado sin explicación.
 *   · `/uncomplete` resta `tasks.coins`; si el bonus estuviera mezclado en esa
 *     fila, descompletar restaría de menos y el saldo se desincronizaría.
 *
 * Nunca lanza: la tarea ya quedó registrada y el bonus es un extra.
 */
export async function awardConsistencyBonus(params: {
  childId: number;
  taskId: string;
  taskName: string;
  daysOfWeek: string | null;
}): Promise<AwardResult> {
  const { childId, taskId, taskName, daysOfWeek } = params;
  const vacio: AwardResult = { bonusCoins: 0, ratio: 0, label: null };

  try {
    const settings = await loadConsistencySettings(childId);
    if (!settings.enabled) return vacio;

    const now = new Date();
    const timeZone = await loadTimeZone(childId);
    const today = routineLocalDay(now, timeZone);

    if (await bonusAlreadyPaidToday(childId, taskId, today)) return vacio;

    const priorDays = await countPriorCompletedDays(childId, taskId, settings.windowDays, timeZone, now);
    // La misma regla que oculta tareas/autoriza canjes también define los
    // días válidos para premios de constancia: un feriado no resta cumplimiento.
    const windows = windowDates(settings.windowDays, new Date());
    let scheduledDays = 0;
    for (const date of windows) {
      if (!isScheduledOn(daysOfWeek, date)) continue;
      const dateLabel = toISODate(date);
      if (!(await getInapplicableTaskIds(childId, new Date(`${dateLabel}T12:00:00-04:00`))).has(taskId)) scheduledDays++;
    }

    const resultado = consistencyBonus({
      completedDays: priorDays + 1, // +1 = la completación de hoy
      scheduledDays,
    });

    if (resultado.bonusCoins <= 0) {
      return { bonusCoins: 0, ratio: resultado.ratio, label: null };
    }

    // Hora JS (UTC) como el resto del ledger, no NOW() (zona de sesión de la BD).
    const sqlNow = now.toISOString().slice(0, 19).replace('T', ' ');
    await pool.execute(
      `INSERT INTO activity_log
         (child_id, type, action, task_id, task_name, coins_change, timestamp, created_at)
       VALUES (?, 'task', 'consistency_bonus', ?, ?, ?, ?, ?)`,
      [childId, taskId, `Constancia: ${taskName}`, resultado.bonusCoins, sqlNow, sqlNow]
    );

    return {
      bonusCoins: resultado.bonusCoins,
      ratio: resultado.ratio,
      label: resultado.tier?.label ?? null,
    };
  } catch (err) {
    logger.warn(`[Consistency] No pude otorgar el bonus de ${taskId}:`, err);
    return vacio;
  }
}

/** Monedas de bonus ya pagadas hoy por esta tarea. 0 si no hay o si falla. */
export async function getTodayBonusTotal(childId: number, taskId: string): Promise<number> {
  try {
    const day = routineLocalDay(new Date(), await loadTimeZone(childId));
    const [rows] = await pool.execute<RowDataPacket[]>(
      `SELECT COALESCE(SUM(coins_change), 0) AS total
         FROM activity_log
        WHERE child_id = ?
          AND task_id = ?
          AND action = 'consistency_bonus'
          AND timestamp >= ? AND timestamp < ?`,
      [childId, taskId, day.startUtc, day.endUtc]
    );

    return Math.max(0, Number(rows[0]?.total ?? 0));
  } catch (err) {
    logger.warn(`[Consistency] No pude leer el bonus de hoy de ${taskId}:`, err);
    return 0;
  }
}

/**
 * Borra el bonus de hoy al descompletar la tarea.
 *
 * Se BORRA en vez de compensar con una fila negativa, y es deliberado: si
 * quedara una fila de bonus más otra que la anula, `bonusAlreadyPaidToday`
 * seguiría viendo la original y volver a completar la tarea nunca volvería a
 * pagar el extra — la niña perdería el bonus para siempre por un descompletar
 * accidental.
 *
 * Sólo se borra la fila DERIVADA (el bonus). El rastro de la tarea en sí
 * queda intacto: las filas de `complete` y `uncomplete` no se tocan.
 *
 * Devuelve las monedas efectivamente quitadas (0 si no borró nada).
 */
export async function reverseTodayBonus(childId: number, taskId: string): Promise<number> {
  const total = await getTodayBonusTotal(childId, taskId);
  if (total <= 0) return 0;

  try {
    const day = routineLocalDay(new Date(), await loadTimeZone(childId));
    await pool.execute(
      `DELETE FROM activity_log
        WHERE child_id = ?
          AND task_id = ?
          AND action = 'consistency_bonus'
          AND timestamp >= ? AND timestamp < ?`,
      [childId, taskId, day.startUtc, day.endUtc]
    );
    return total;
  } catch (err) {
    logger.warn(`[Consistency] No pude revertir el bonus de ${taskId}:`, err);
    return 0;
  }
}

// ─────────────────────────────────────────────────────────────
// Panorama para el panel de papá y la tira de días del frontend
// ─────────────────────────────────────────────────────────────

export interface ConsistencyDay {
  date: string;      // YYYY-MM-DD
  scheduled: boolean;
  completed: boolean;
}

export interface TaskConsistency {
  taskId: string;
  name: string;
  emoji: string;
  days: ConsistencyDay[];
  completedDays: number;
  scheduledDays: number;
  ratio: number;
  /** Lo que pagaría hoy de bonus si se mantiene este ritmo. */
  bonusCoins: number;
  /** Marca para el panel de papá: la tarea se está cayendo. */
  needsAttention: boolean;
}

/**
 * Constancia de todas las tareas activas del niño en la ventana móvil.
 *
 * Reemplaza lo que antes hacía el cron por su cuenta: el algoritmo detectaba
 * la caída de una tarea y le movía el precio en silencio. Ahora la detección
 * se muestra y la decisión (bajar el precio, partir la tarea, cambiar el
 * reforzador) la toma el padre.
 *
 * Una sola query para todas las tareas, no una por tarea.
 */
export async function getConsistencyOverview(
  childId: number,
  today: Date = new Date()
): Promise<TaskConsistency[]> {
  const settings = await loadConsistencySettings(childId);
  const windowDays = settings.windowDays;

  // NOTA: `tasks` NO tiene columna `active` en este esquema (verificado contra
  // producción 2026-08-26) — el tipo `Task.active` del frontend no se
  // corresponde con una columna real. Filtrar por ella tiraba
  // ER_BAD_FIELD_ERROR y dejaba el panel de constancia vacío.
  const [taskRows] = await pool.execute<RowDataPacket[]>(
    `SELECT id, name, emoji, days_of_week
       FROM tasks
      WHERE child_id = ?`,
    [childId]
  );

  const timeZone = await loadTimeZone(childId);
  // Primer día local de la ventana: el límite inferior es su medianoche LOCAL, no
  // `CURRENT_DATE` de la BD (rueda a las 20:00 hora de Santo Domingo).
  const firstDay = routineLocalDay(new Date(today.getTime() - (windowDays - 1) * 86_400_000), timeZone);
  const [logRows] = await pool.execute<RowDataPacket[]>(
    // DATE_FORMAT: un DATETIME como objeto Date depende de la zona del servidor;
    // el texto UTC se convierte a día LOCAL abajo.
    `SELECT task_id, DATE_FORMAT(timestamp, '%Y-%m-%d %H:%i:%s') AS ts
       FROM activity_log
      WHERE child_id = ?
        AND type = 'task'
        AND action = 'complete'
        AND timestamp >= ?`,
    [childId, firstDay.startUtc]
  );

  // task_id → set de fechas YYYY-MM-DD (día local) completadas
  const completedByTask = logRows.reduce<Map<string, Set<string>>>((acc, row) => {
    const fecha = localDate(fromSqlUtc(row.ts), timeZone);
    const actual = acc.get(row.task_id) ?? new Set<string>();
    actual.add(fecha);
    return acc.set(row.task_id, actual);
  }, new Map());

  // `windowDates` lee el calendario del servidor: se le pasa el mediodía del día LOCAL.
  const fechas = windowDates(windowDays, new Date(`${localDate(today, timeZone)}T12:00:00`));
  const excludedByDate = new Map<string, Set<string>>();
  for (const fecha of fechas) {
    const iso = toISODate(fecha);
    excludedByDate.set(iso, await getInapplicableTaskIds(childId, new Date(`${iso}T12:00:00-04:00`)));
  }

  return taskRows.map(task => {
    const completadas = completedByTask.get(task.id) ?? new Set<string>();

    const days: ConsistencyDay[] = fechas.map(fecha => {
      const iso = toISODate(fecha);
      return {
        date: iso,
        scheduled: isScheduledOn(task.days_of_week, fecha) && !excludedByDate.get(iso)?.has(task.id),
        completed: completadas.has(iso),
      };
    });

    // Sólo cuentan las completaciones en días programados: hacer una tarea de
    // martes un domingo no debería inflar su constancia.
    const completedDays = days.filter(d => d.scheduled && d.completed).length;
    const scheduledDays = days.filter(d => d.scheduled).length;

    const resultado = consistencyBonus({ completedDays, scheduledDays });

    return {
      taskId: task.id,
      name: task.name,
      emoji: task.emoji ?? '📌',
      days,
      completedDays,
      scheduledDays,
      ratio: resultado.ratio,
      bonusCoins: resultado.bonusCoins,
      needsAttention: scheduledDays > 0 && resultado.ratio < NEEDS_ATTENTION_RATIO,
    };
  });
}
