import { pool } from './database.js';
import { getInapplicableTaskIds } from './taskApplicability.js';

import { logger } from '../utils/logger.js';
// Reward requirements are reusable: any reward may require any task on
// selected ISO weekdays (1=Monday ... 7=Sunday).
export interface RewardPrerequisite {
  taskId: string;
  taskName: string;
  daysOfWeek: string;
  appliesToday: boolean;
  completedToday: boolean;
}

export interface RewardPrerequisiteStatus {
  rewardId: string;
  eligible: boolean;
  requirements: RewardPrerequisite[];
  missing: RewardPrerequisite[];
}

/** Row shape from reward_prerequisites joined to tasks. */
interface PrerequisiteRule {
  task_id: string;
  days_of_week: string;
  task_name: string | null;
  end_time: string | null;
}

export function localCalendarDay(instant: Date = new Date()): {
  isoDate: string; weekday: number; startUtc: string; endUtc: string;
} {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Santo_Domingo', year: 'numeric', month: '2-digit', day: '2-digit'
  }).formatToParts(instant);
  const find = (part: string) => parts.find(p => p.type === part)?.value ?? '';
  const isoDate = `${find('year')}-${find('month')}-${find('day')}`;
  // Derive ISO weekday from the local calendar DATE, without host timezone.
  const localMidday = new Date(`${isoDate}T12:00:00Z`);
  const weekday = localMidday.getUTCDay() || 7;

  // Dominican Republic is UTC-04 throughout the year (no DST).
  const dayStart = new Date(`${isoDate}T04:00:00Z`);
  const nextStart = new Date(dayStart.getTime() + 86_400_000);
  const sqlTime = (date: Date) => date.toISOString().slice(0, 19).replace('T', ' ');
  return { isoDate, weekday, startUtc: sqlTime(dayStart), endUtc: sqlTime(nextStart) };
}

export function appliesOnWeekday(daysOfWeek: string | null, weekday: number): boolean {
  if (!daysOfWeek || !daysOfWeek.trim()) return true;
  return daysOfWeek.split(',').map(x => Number(x.trim())).includes(weekday);
}

/** Una tarea-requisito deja de exigirse cuando su horario terminó hace más de esto. */
export const PREREQUISITE_EXPIRY_MINUTES = 180;

/** Minutos transcurridos del día en hora local de Santo Domingo (UTC-4 fijo). */
export function localMinutesOfDay(instant: Date = new Date()): number {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'America/Santo_Domingo', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
  }).formatToParts(instant);
  const find = (part: string) => Number(parts.find(p => p.type === part)?.value ?? 0);
  return find('hour') * 60 + find('minute');
}

/**
 * true si el horario de la tarea (`tasks.end_time`, 'HH:MM[:SS]') terminó hace
 * más de PREREQUISITE_EXPIRY_MINUTES. Falla cerrado: sin hora o con formato
 * inválido la tarea sigue siendo requisito.
 */
export function isTaskWindowExpired(endTime: string | null, nowMinutes: number): boolean {
  const match = /^(\d{1,2}):(\d{2})/.exec(endTime ?? '');
  if (!match) return false;
  const endMinutes = Number(match[1]) * 60 + Number(match[2]);
  return nowMinutes - endMinutes > PREREQUISITE_EXPIRY_MINUTES;
}

export async function getRewardPrerequisiteStatus(
  childId: number,
  rewardId: string,
  now: Date = new Date()
): Promise<RewardPrerequisiteStatus> {
  const { weekday, startUtc, endUtc } = localCalendarDay(now);
  const nowMinutes = localMinutesOfDay(now);
  const inapplicable = await getInapplicableTaskIds(childId, now);
  let rules: PrerequisiteRule[];
  try {
    const [ruleRows] = await pool.execute(
      `SELECT p.task_id, p.days_of_week, t.name AS task_name, t.end_time
         FROM reward_prerequisites p
         LEFT JOIN tasks t ON t.id=p.task_id AND t.child_id=p.child_id
        WHERE p.child_id=? AND p.reward_id=? AND p.enabled=1
        ORDER BY p.sort_order, p.id`,
      [childId, rewardId]
    ) as any[];
    rules = ruleRows as typeof rules;
  } catch (error) {
    // The deploy workflow does not apply SQL migrations automatically.
    // Keep pre-migration redemptions working rather than taking the whole
    // shop offline. The requirement becomes enforced as soon as 010 is applied.
    if ((error as {code?: string})?.code !== 'ER_NO_SUCH_TABLE') throw error;
    logger.warn('[Prerequisites] DB migration 010 missing; existing rewards remain operational');
    return { rewardId, eligible: true, requirements: [], missing: [] };
  }
  const isRequiredNow = (r: PrerequisiteRule): boolean =>
    appliesOnWeekday(r.days_of_week, weekday) && !inapplicable.has(r.task_id) && !isTaskWindowExpired(r.end_time, nowMinutes);
  const activeRules = rules.filter(isRequiredNow);

  if (!activeRules.length) {
    return { rewardId, eligible: true, requirements: [], missing: [] };
  }

  // Last action for each task in the child's CURRENT local day decides status.
  // A later uncomplete invalidates a previous complete; yesterday never counts.
  const [eventRows] = await pool.execute(
    `SELECT task_id, action
       FROM activity_log
      WHERE child_id=? AND type='task'
        AND action IN ('complete', 'uncomplete')
        AND timestamp >= ? AND timestamp < ? AND timestamp <= ?
      ORDER BY timestamp DESC, id DESC`,
    [childId, startUtc, endUtc, now.toISOString().slice(0, 19).replace('T', ' ')]
  ) as any[];

  const latestAction = new Map<string, string>();
  for (const event of eventRows as Array<{task_id:string|null; action:string}>) {
    if (event.task_id && !latestAction.has(event.task_id)) {
      latestAction.set(event.task_id, event.action);
    }
  }

  const requirements: RewardPrerequisite[] = rules.map(r => {
    const appliesToday = isRequiredNow(r);
    return {
      taskId: r.task_id,
      taskName: r.task_name ?? 'Actividad pendiente',
      daysOfWeek: r.days_of_week,
      appliesToday,
      completedToday: appliesToday && r.task_name !== null &&
        latestAction.get(r.task_id) === 'complete'
    };
  });
  const missing = requirements.filter(r => r.appliesToday && !r.completedToday);
  return { rewardId, eligible: missing.length === 0, requirements, missing };
}
