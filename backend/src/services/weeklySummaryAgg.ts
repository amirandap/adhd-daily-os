/**
 * Agregación PURA del resumen semanal para papá (sin I/O: testeable sin BD).
 * La carga de datos vive en services/weeklySummary.ts.
 */
import { isScheduledOn } from '../utils/schedule.js';

export interface SummaryTask {
  id: string;
  name: string;
  emoji: string;
  daysOfWeek: string | null;
  /** Día local (YYYY-MM-DD) en que se creó la tarea; no cuenta antes de esa fecha. */
  createdDate: string | null;
}

export interface SummaryLogRow {
  type: string;
  action: string;
  task_id: string | null;
  task_name: string | null;
  reward_id: string | null;
  reward_name: string | null;
  coins_change: number;
  difficulty_feedback: string | null;
}

export interface StreakInfo { current: number; best: number }

export interface WeeklySummaryInput {
  /** 7 fechas locales lunes..domingo. */
  dates: string[];
  /** Hoy (local). Los días posteriores no cuentan para la tasa. */
  today: string;
  tasks: SummaryTask[];
  logsByDay: Record<string, SummaryLogRow[]>;
  /** Tareas no aplicables hoy (calendario enlazado). */
  inapplicableToday?: Set<string>;
  streak: StreakInfo;
}

export interface DaySummary { date: string; completed: number; scheduled: number; isFuture: boolean }
export interface TaskCount { taskId: string | null; name: string; emoji: string; count: number }
export interface RewardCount { name: string; count: number; coins: number }

export interface WeeklySummary {
  weekStart: string;
  weekEnd: string;
  days: DaySummary[];
  totals: {
    completed: number;
    scheduled: number;
    /** 0..1 o null si no hubo tareas programadas. */
    completionRate: number | null;
    coinsEarned: number;
    coinsSpent: number;
  };
  mostSkipped: TaskCount[];
  hardest: TaskCount[];
  rewardsRedeemed: RewardCount[];
  streak: StreakInfo;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const SPENDING_ACTIONS = new Set(['redeem', 'apply', 'undo_redeem']);

export function isValidDate(value: string): boolean {
  if (!DATE_RE.test(value)) return false;
  const d = new Date(`${value}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

export function shiftDate(date: string, days: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Lunes de la semana (lunes..domingo) que contiene `date`. */
export function mondayOf(date: string): string {
  const weekday = new Date(`${date}T12:00:00Z`).getUTCDay() || 7; // 1=lun..7=dom
  return shiftDate(date, 1 - weekday);
}

export function weekDates(anyDateInWeek: string): string[] {
  const monday = mondayOf(anyDateInWeek);
  return Array.from({ length: 7 }, (_, i) => shiftDate(monday, i));
}

/** Fecha de calendario YYYY-MM-DD → Date local al mediodía (para isScheduledOn, que usa getDay()). */
const calendarDate = (date: string): Date => {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d, 12, 0, 0, 0);
};

/** Tareas netas completadas ese día: complete − uncomplete por task_id (>0). */
export function netCompletedTaskIds(rows: SummaryLogRow[]): Set<string> {
  const net = new Map<string, number>();
  for (const row of rows) {
    if (row.type !== 'task' || !row.task_id) continue;
    if (row.action === 'complete') net.set(row.task_id, (net.get(row.task_id) ?? 0) + 1);
    else if (row.action === 'uncomplete') net.set(row.task_id, (net.get(row.task_id) ?? 0) - 1);
  }
  return new Set([...net].filter(([, n]) => n > 0).map(([id]) => id));
}

export function buildWeeklySummary(input: WeeklySummaryInput): WeeklySummary {
  const { dates, today, tasks, logsByDay, streak } = input;
  const inapplicableToday = input.inapplicableToday ?? new Set<string>();

  const isApplicable = (task: SummaryTask, date: string) =>
    (!task.createdDate || task.createdDate <= date) &&
    isScheduledOn(task.daysOfWeek, calendarDate(date)) &&
    !(date === today && inapplicableToday.has(task.id));

  const scheduledDays = new Map<string, number>();
  const doneOnScheduledDays = new Map<string, number>();
  const hardCounts = new Map<string, TaskCount>();
  const rewardCounts = new Map<string, RewardCount & { net: number }>();
  let coinsEarned = 0;
  let coinsSpent = 0;

  const days: DaySummary[] = dates.map(date => {
    const rows = logsByDay[date] ?? [];
    const isFuture = date > today;
    const doneIds = netCompletedTaskIds(rows);

    let scheduled = 0;
    if (!isFuture) {
      for (const task of tasks) {
        if (!isApplicable(task, date)) continue;
        scheduled += 1;
        scheduledDays.set(task.id, (scheduledDays.get(task.id) ?? 0) + 1);
        if (doneIds.has(task.id)) doneOnScheduledDays.set(task.id, (doneOnScheduledDays.get(task.id) ?? 0) + 1);
      }
    }

    for (const row of rows) {
      const coins = Number(row.coins_change) || 0;
      if (SPENDING_ACTIONS.has(row.action)) coinsSpent -= coins;
      else coinsEarned += coins;

      if (row.type === 'task' && row.action === 'complete' && row.difficulty_feedback === 'angry') {
        const key = row.task_id ?? row.task_name ?? '?';
        const prev = hardCounts.get(key);
        if (prev) prev.count += 1;
        else {
          const task = tasks.find(t => t.id === row.task_id);
          hardCounts.set(key, {
            taskId: row.task_id, name: task?.name ?? row.task_name ?? 'Tarea', emoji: task?.emoji ?? '', count: 1,
          });
        }
      }
      if (row.type === 'reward' && (row.action === 'redeem' || row.action === 'undo_redeem')) {
        const key = row.reward_id ?? row.reward_name ?? '?';
        const delta = row.action === 'redeem' ? 1 : -1;
        const prev = rewardCounts.get(key) ?? { name: row.reward_name ?? 'Premio', count: 0, coins: 0, net: 0 };
        prev.net += delta;
        prev.coins += row.action === 'redeem' ? Math.abs(coins) : -Math.abs(coins);
        prev.count = prev.net;
        rewardCounts.set(key, prev);
      }
    }

    return { date, completed: doneIds.size, scheduled, isFuture };
  });

  const scheduledTotal = [...scheduledDays.values()].reduce((a, b) => a + b, 0);
  const doneScheduled = [...doneOnScheduledDays.values()].reduce((a, b) => a + b, 0);

  const mostSkipped: TaskCount[] = tasks
    .map(task => ({
      taskId: task.id, name: task.name, emoji: task.emoji,
      count: (scheduledDays.get(task.id) ?? 0) - (doneOnScheduledDays.get(task.id) ?? 0),
    }))
    .filter(t => t.count > 0)
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'es'))
    .slice(0, 3);

  const hardest = [...hardCounts.values()]
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'es'))
    .slice(0, 3);

  const rewardsRedeemed: RewardCount[] = [...rewardCounts.values()]
    .filter(r => r.net > 0)
    .map(({ name, count, coins }) => ({ name, count, coins: Math.max(0, coins) }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'es'));

  return {
    weekStart: dates[0],
    weekEnd: dates[dates.length - 1],
    days,
    totals: {
      completed: days.reduce((sum, d) => sum + d.completed, 0),
      scheduled: scheduledTotal,
      completionRate: scheduledTotal > 0 ? Math.round((doneScheduled / scheduledTotal) * 1000) / 1000 : null,
      coinsEarned,
      coinsSpent: Math.max(0, coinsSpent),
    },
    mostSkipped,
    hardest,
    rewardsRedeemed,
    streak,
  };
}
