/**
 * Carga de datos del resumen semanal (parametrizado por child_id) y delegación
 * en la agregación pura de weeklySummaryAgg.ts.
 */
import type { RowDataPacket } from 'mysql2';
import { pool } from './database.js';
import { getRoutineDayWindow } from './routine.js';
import { getInapplicableTaskIds } from './taskApplicability.js';
import { localDate } from '../utils/tz.js';
import {
  buildWeeklySummary, shiftDate, weekDates,
  type SummaryLogRow, type SummaryTask, type WeeklySummary,
} from './weeklySummaryAgg.js';

/** Instante que cae dentro del día local `date` para cualquier zona UTC-12..UTC+11. */
const noonUtc = (date: string) => new Date(`${date}T12:00:00Z`);

const asDateString = (value: unknown): string | null => {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).slice(0, 10);
};

export async function loadWeeklySummary(childId: number, anyDateInWeek: string | undefined): Promise<WeeklySummary> {
  const todayWindow = await getRoutineDayWindow(childId);
  const today = todayWindow.date;
  const dates = weekDates(anyDateInWeek ?? today);

  const windows = await Promise.all(dates.map(d => getRoutineDayWindow(childId, noonUtc(d))));

  const [taskRows] = await pool.execute<RowDataPacket[]>(
    'SELECT id, name, emoji, days_of_week, created_at FROM tasks WHERE child_id = ?',
    [childId]
  );
  const tasks: SummaryTask[] = taskRows.map(r => ({
    id: String(r.id), name: String(r.name), emoji: String(r.emoji ?? ''),
    daysOfWeek: r.days_of_week ?? null,
    createdDate: r.created_at ? localDate(new Date(r.created_at)) : null,
  }));

  const logsByDay: Record<string, SummaryLogRow[]> = {};
  await Promise.all(dates.map(async (date, i) => {
    if (date > today) { logsByDay[date] = []; return; }
    const [rows] = await pool.execute<RowDataPacket[]>(
      `SELECT type, action, task_id, task_name, reward_id, reward_name, coins_change, difficulty_feedback
         FROM activity_log
        WHERE child_id = ? AND timestamp >= ? AND timestamp < ?`,
      [childId, windows[i].startUtc, windows[i].endUtc]
    );
    logsByDay[date] = rows as unknown as SummaryLogRow[];
  }));

  let streak = { current: 0, best: 0 };
  const [statRows] = await pool.execute<RowDataPacket[]>(
    'SELECT current_streak, best_streak, last_activity_date FROM child_stats WHERE child_id = ? LIMIT 1',
    [childId]
  );
  if (statRows[0]) {
    const last = asDateString(statRows[0].last_activity_date);
    const alive = last !== null && last >= shiftDate(today, -1);
    streak = {
      current: alive ? Number(statRows[0].current_streak) || 0 : 0,
      best: Number(statRows[0].best_streak) || 0,
    };
  }

  const inapplicableToday = dates.includes(today) ? await getInapplicableTaskIds(childId) : new Set<string>();

  return buildWeeklySummary({ dates, today, tasks, logsByDay, inapplicableToday, streak });
}
