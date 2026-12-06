import { describe, expect, it } from 'vitest';
import {
  buildWeeklySummary, isValidDate, mondayOf, netCompletedTaskIds, shiftDate, weekDates,
  type SummaryLogRow, type SummaryTask,
} from '../src/services/weeklySummaryAgg.js';

const log = (over: Partial<SummaryLogRow>): SummaryLogRow => ({
  type: 'task', action: 'complete', task_id: null, task_name: null, reward_id: null, reward_name: null,
  coins_change: 0, difficulty_feedback: null, ...over,
});
const task = (id: string, over: Partial<SummaryTask> = {}): SummaryTask => ({
  id, name: `Tarea ${id}`, emoji: '✅', daysOfWeek: null, createdDate: null, ...over,
});

describe('fechas de la semana', () => {
  it('lunes..domingo, con domingo perteneciendo a la semana anterior al lunes siguiente', () => {
    expect(mondayOf('2026-12-06')).toBe('2026-11-30'); // domingo
    expect(mondayOf('2026-11-30')).toBe('2026-11-30'); // lunes
    expect(weekDates('2026-12-03')).toEqual([
      '2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06',
    ]);
    expect(shiftDate('2026-12-31', 1)).toBe('2027-01-01');
  });
  it('valida fechas reales', () => {
    expect(isValidDate('2026-02-30')).toBe(false);
    expect(isValidDate('2026-2-3')).toBe(false);
    expect(isValidDate('2026-12-06')).toBe(true);
  });
});

describe('netCompletedTaskIds', () => {
  it('complete - uncomplete por tarea', () => {
    const rows = [
      log({ task_id: 'a' }), log({ task_id: 'a', action: 'uncomplete' }),
      log({ task_id: 'b' }), log({ type: 'reward', action: 'redeem', task_id: null }),
    ];
    expect([...netCompletedTaskIds(rows)]).toEqual(['b']);
  });
});

describe('buildWeeklySummary', () => {
  const dates = weekDates('2026-12-02'); // lun 30-nov .. dom 6-dic
  const base = { dates, today: '2026-12-02', streak: { current: 3, best: 9 } };

  it('tasa de cumplimiento solo con días <= hoy y tareas programadas', () => {
    const tasks = [task('a'), task('b', { daysOfWeek: '1,2' })]; // b solo lun y mar
    const logsByDay = {
      '2026-11-30': [log({ task_id: 'a', coins_change: 5 }), log({ task_id: 'b', coins_change: 3 })],
      '2026-12-01': [log({ task_id: 'a', coins_change: 5 })],
      '2026-12-02': [],
    };
    const s = buildWeeklySummary({ ...base, tasks, logsByDay });
    // lun: a,b | mar: a,b | mié: a  => 5 programadas; hechas: lun a,b + mar a = 3
    expect(s.totals.scheduled).toBe(5);
    expect(s.totals.completed).toBe(3);
    expect(s.totals.completionRate).toBe(0.6);
    expect(s.days.find(d => d.date === '2026-12-05')).toMatchObject({ isFuture: true, scheduled: 0 });
    expect(s.totals.coinsEarned).toBe(13);
    // más saltadas: b (mar) y a (mié) -> 1 cada una, orden por nombre
    expect(s.mostSkipped.map(t => [t.taskId, t.count])).toEqual([['a', 1], ['b', 1]]);
  });

  it('sin tareas programadas: tasa null, sin NaN', () => {
    const s = buildWeeklySummary({ ...base, tasks: [], logsByDay: {} });
    expect(s.totals.completionRate).toBeNull();
    expect(s.mostSkipped).toEqual([]);
  });

  it('tareas creadas después del día no cuentan; las no aplicables hoy tampoco', () => {
    const tasks = [task('a', { createdDate: '2026-12-02' }), task('b')];
    const s = buildWeeklySummary({ ...base, tasks, logsByDay: {}, inapplicableToday: new Set(['b']) });
    // a: solo mié (1). b: lun, mar (mié inaplicable) (2)
    expect(s.totals.scheduled).toBe(3);
  });

  it('monedas gastadas (canjes y castigos) y premios con deshacer', () => {
    const logsByDay = {
      '2026-12-01': [
        log({ type: 'reward', action: 'redeem', reward_id: 'r1', reward_name: 'Helado', coins_change: -10 }),
        log({ type: 'reward', action: 'redeem', reward_id: 'r1', reward_name: 'Helado', coins_change: -10 }),
        log({ type: 'reward', action: 'undo_redeem', reward_id: 'r1', reward_name: 'Helado', coins_change: 10 }),
        log({ type: 'reward', action: 'redeem', reward_id: 'r2', reward_name: 'Peli', coins_change: -4 }),
        log({ type: 'reward', action: 'undo_redeem', reward_id: 'r2', reward_name: 'Peli', coins_change: 4 }),
        log({ type: 'punishment', action: 'apply', coins_change: -2 }),
      ],
    };
    const s = buildWeeklySummary({ ...base, tasks: [], logsByDay });
    expect(s.rewardsRedeemed).toEqual([{ name: 'Helado', count: 1, coins: 10 }]);
    expect(s.totals.coinsSpent).toBe(12);
    expect(s.totals.coinsEarned).toBe(0);
  });

  it('tareas difíciles: solo feedback angry, top 3', () => {
    const rows = (id: string, n: number) => Array.from({ length: n }, () => log({ task_id: id, difficulty_feedback: 'angry' }));
    const tasks = ['a', 'b', 'c', 'd'].map(id => task(id));
    const logsByDay = {
      '2026-11-30': [...rows('a', 1), ...rows('b', 3), ...rows('c', 2), ...rows('d', 1), log({ task_id: 'a', difficulty_feedback: 'happy' })],
    };
    const s = buildWeeklySummary({ ...base, tasks, logsByDay });
    expect(s.hardest.map(t => [t.taskId, t.count])).toEqual([['b', 3], ['c', 2], ['a', 1]]);
  });
});
