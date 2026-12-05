import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import express from 'express';
import request from 'supertest';

const mocks = vi.hoisted(() => {
  const execute = vi.fn();
  const connection = { execute, beginTransaction: vi.fn(), commit: vi.fn(), rollback: vi.fn(), release: vi.fn() };
  return {
    execute, connection, getConnection: vi.fn(async () => connection),
    createRecord: vi.fn(async () => ({ id: 'activity' })),
    sumField: vi.fn(async () => 1000),
  };
});
vi.mock('../src/services/database.js', () => ({
  pool: { execute: mocks.execute, getConnection: mocks.getConnection },
  TABLES: { REWARDS: 'rewards', ACTIVITY_LOG: 'activity_log', CHILD_STATS: 'child_stats' },
  getAllRecords: vi.fn(async () => []),
  findRecordsByField: vi.fn(async (_table, _field, id) => [{ id, fields: {
    id, cost: 10, name: 'Pantallas', time_slot_id: 'pantallas', ha_action: null,
  } }]),
  createRecord: mocks.createRecord, sumField: mocks.sumField,
  updateRecord: vi.fn(), deleteRecord: vi.fn(),
}));
vi.mock('../src/middleware/auth.js', () => ({
  requireParentOrg: (req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (req.headers['x-parent'] !== 'true') return res.status(401).json({ code: 'Unauthorized' });
    req.organizationId = 'my-family';
    next();
  },
}));
vi.mock('../src/middleware/rateLimiters.js', () => ({
  strictLimiter: (_req: unknown, _res: unknown, next: () => void) => next(),
}));
vi.mock('../src/services/homeassistant.service.js', () => ({
  HomeAssistantService: { executeAction: vi.fn() },
}));

import routineRouter from '../src/routes/routine.js';
import rewardsRouter from '../src/routes/rewards.js';
import {
  getRoutineShopAccess, getRoutineState, routineLocalDay, routineScheduleSchema,
  type RoutineSchedule,
} from '../src/services/routine.js';
import { clearApplicabilityCache } from '../src/services/taskApplicability.js';

const app = express();
app.use(express.json());
app.use((req, _res, next) => { req.childId = 2; next(); });
app.use('/api/routine', routineRouter);
app.use('/api/rewards', rewardsRouter);

const plan = (): RoutineSchedule => ({
  enabled: true, name: 'Mi rutina', timeZone: 'America/Santo_Domingo', revision: 1,
  blocks: [
    { id: 'almuerzo', kind: 'task', title: 'Almorzar', taskId: 'comer-almuerzo', daysOfWeek: [1, 2, 3, 4, 5, 6, 7], startTime: '12:00', endTime: '13:30' },
    { id: 'descanso', kind: 'shop', title: 'Mi descanso', categoryIds: ['pantallas'], daysOfWeek: [1, 2, 3, 4, 5, 6, 7], startTime: '13:00', endTime: '14:00' },
    { id: 'otra-tienda', kind: 'shop', title: 'Otros premios', categoryIds: ['premios'], daysOfWeek: [1, 2, 3, 4, 5, 6, 7], startTime: '13:00', endTime: '15:00' },
  ],
});
const now = new Date('2026-10-12T17:15:00Z'); // Monday 13:15 Dominican time
/** Débitos de canje escritos (el INSERT corre dentro de la transacción del lock por niño). */
const debits = () => mocks.execute.mock.calls.filter(([sql]) => String(sql).includes('INSERT INTO activity_log'));
let stored: RoutineSchedule | null;
let events: Array<{ task_id: string; action: string }>;
let advances: Array<{ block_id: string }>;

beforeEach(() => {
  clearApplicabilityCache();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(now);
  stored = plan(); events = []; advances = [];
  mocks.execute.mockReset();
  mocks.execute.mockImplementation(async (sql: string) => {
    if (sql.includes('FROM routine_schedules')) return [stored ? [{
      enabled: stored.enabled ? 1 : 0, name: stored.name, time_zone: stored.timeZone,
      revision: stored.revision, blocks: JSON.stringify(stored.blocks),
    }] : [], []];
    if (sql.includes('FROM activity_log') && sql.includes('task_id, action')) return [events, []];
    if (sql.includes('FROM routine_block_progress')) return [advances, []];
    if (sql.includes('FROM children')) return [[{ id: 2 }], []];
    if (sql.includes('SUM(coins_change)')) return [[{ balance: 1000 }], []];
    if (sql.includes('INSERT INTO activity_log')) return [{ affectedRows: 1, insertId: 7 }, []];
    if (sql.includes('FROM tasks')) return [[{ id: 'comer-almuerzo' }], []];
    if (sql.includes('FROM categories')) return [[{ id: 'pantallas' }, { id: 'premios' }], []];
    if (sql.includes('INSERT INTO routine_schedules')) { stored = { ...stored!, revision: 2 }; return [{ affectedRows: 1 }, []]; }
    if (sql.includes('INSERT INTO routine_block_progress')) { advances = [{ block_id: 'descanso' }]; return [{ affectedRows: 1 }, []]; }
    return [[], []];
  });
  vi.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => vi.useRealTimers());

describe('routine schedule validation', () => {
  it('accepts linked task with a required fallback and ISO weekdays', () => {
    const value = plan();
    value.blocks[0].calendarLink = { uid: 'event@example.com', title: 'Colegio', anchor: 'end', offsetMinutes: 15 };
    expect(routineScheduleSchema.safeParse(value).success).toBe(true);
  });

  it('allows the same task in blocks on disjoint weekdays', () => {
    const value = plan();
    value.blocks[0].daysOfWeek = [1, 3];
    value.blocks.push({ ...value.blocks[0], id: 'otro-horario', daysOfWeek: [2, 4], startTime: '17:45', endTime: '18:15' });
    expect(routineScheduleSchema.safeParse(value).success).toBe(true);
  });

  it.each([
    ['duplicate block ids', (value: RoutineSchedule) => { value.blocks[1].id = value.blocks[0].id; }],
    ['duplicate tasks on the same days', (value: RoutineSchedule) => { value.blocks.push({ ...value.blocks[0], id: 'duplicado' }); }],
    ['empty shop categories', (value: RoutineSchedule) => { value.blocks[1].categoryIds = []; }],
    ['invalid time zone', (value: RoutineSchedule) => { value.timeZone = 'Mars/Olympus'; }],
    ['overnight hours', (value: RoutineSchedule) => { value.blocks[0].endTime = '01:00'; }],
    ['Sunday zero', (value: RoutineSchedule) => { value.blocks[0].daysOfWeek = [0]; }],
    ['shop calendar links', (value: RoutineSchedule) => { value.blocks[1].calendarLink = { uid: 'x', title: 'x', anchor: 'end', offsetMinutes: 0 }; }],
    ['missing fallback', (value: RoutineSchedule) => { delete (value.blocks[0] as Partial<typeof value.blocks[0]>).startTime; }],
  ])('rejects %s', (_label, change) => {
    const value = plan(); change(value);
    expect(routineScheduleSchema.safeParse(value).success).toBe(false);
  });
});

describe('local calendar dates', () => {
  it('uses the current local date at UTC midnight', () => {
    expect(routineLocalDay(new Date('2026-10-13T02:00:00Z'), 'America/Santo_Domingo')).toMatchObject({
      date: '2026-10-12', weekday: 1, startUtc: '2026-10-12 04:00:00', endUtc: '2026-10-13 04:00:00',
    });
  });
  it('handles a 23-hour daylight-saving day', () => {
    expect(routineLocalDay(new Date('2026-03-08T18:00:00Z'), 'America/New_York')).toMatchObject({
      startUtc: '2026-03-08 05:00:00', endUtc: '2026-03-09 04:00:00',
    });
  });
  it('handles a 25-hour daylight-saving day', () => {
    expect(routineLocalDay(new Date('2026-11-01T18:00:00Z'), 'America/New_York')).toMatchObject({
      startUtc: '2026-11-01 04:00:00', endUtc: '2026-11-02 05:00:00',
    });
  });
});

describe('shop linear order and windows', () => {
  it('requires earlier unfinished tasks and exposes only the current shop', () => {
    expect(getRoutineShopAccess(plan(), [], [], now)).toEqual([]);
    expect(getRoutineShopAccess(plan(), ['comer-almuerzo'], [], now)).toEqual([
      { blockId: 'descanso', categoryIds: ['pantallas'], startTime: '13:00', endTime: '14:00' },
    ]);
  });
  it('does not block a fixed shop with fallback times of a calendar-linked task', () => {
    const value = plan();
    value.blocks[0].startTime = '20:00';
    value.blocks[0].endTime = '20:30';
    value.blocks[0].calendarLink = { uid: 'early-event', title: 'Actividad de la mañana', anchor: 'start', offsetMinutes: 0 };
    value.blocks[1].startTime = '08:00';
    value.blocks[1].endTime = '09:00';
    const morning = new Date('2026-10-12T12:15:00Z');
    expect(getRoutineShopAccess(value, [], [], morning)).toEqual([
      { blockId: 'descanso', categoryIds: ['pantallas'], startTime: '08:00', endTime: '09:00' },
    ]);
    // Fixed windows and prior shop visits still apply without calendar data.
    expect(getRoutineShopAccess(value, [], [], new Date('2026-10-12T11:59:00Z'))).toEqual([]);
    expect(getRoutineShopAccess(value, [], ['descanso'], morning)).toEqual([]);
  });
  it('advancing a shop unlocks the next category, without buying anything', () => {
    expect(getRoutineShopAccess(plan(), ['comer-almuerzo'], ['descanso'], now)[0].categoryIds).toEqual(['premios']);
  });
  it('expired blocks do not soft-lock later spaces; end time is exclusive', () => {
    const access = getRoutineShopAccess(plan(), [], [], new Date('2026-10-12T18:00:00Z'));
    expect(access[0].blockId).toBe('otra-tienda');
  });
  it('future shops and non-scheduled weekdays stay closed', () => {
    expect(getRoutineShopAccess(plan(), ['comer-almuerzo'], [], new Date('2026-10-12T16:59:00Z'))).toEqual([]);
    const value = plan(); value.blocks.forEach(entry => { entry.daysOfWeek = [2]; });
    expect(getRoutineShopAccess(value, ['comer-almuerzo'], [], now)).toEqual([]);
  });
});

describe('routine API and scoped persistence', () => {
  it('returns authoritative state and uses the latest complete/uncomplete event', async () => {
    events = [{ task_id: 'comer-almuerzo', action: 'uncomplete' }, { task_id: 'comer-almuerzo', action: 'complete' }];
    const response = await request(app).get('/api/routine');
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ childId: 2, date: '2026-10-12', completedTaskIds: [], completedBlockIds: [], shopAccess: [] });
    const eventQuery = mocks.execute.mock.calls.find(([sql]) => sql.includes('task_id, action'))!;
    expect(eventQuery[1]).toEqual([2, '2026-10-12 04:00:00', '2026-10-13 04:00:00', '2026-10-12 17:15:00']);
  });
  it('isolates shop visits by child, local date and schedule revision', async () => {
    await getRoutineState(2, now);
    const query = mocks.execute.mock.calls.find(([sql]) => sql.includes('FROM routine_block_progress'))!;
    expect(query[1]).toEqual([2, '2026-10-12', 1]);
  });
  it('returns the authoritative child scope even without a saved schedule', async () => {
    stored = null;
    const response = await request(app).get('/api/routine');
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ childId: 2, schedule: null, shopAccess: [] });
  });
  it('explicitly returns 503 when migration 012 is missing', async () => {
    mocks.execute.mockRejectedValueOnce({ code: 'ER_NO_SUCH_TABLE' });
    const response = await request(app).get('/api/routine');
    expect(response.status).toBe(503);
    expect(response.body.code).toBe('ROUTINE_MIGRATION_REQUIRED');
  });
  it('requires a parent to save', async () => {
    expect((await request(app).put('/api/routine').send(plan())).status).toBe(401);
    expect(mocks.connection.beginTransaction).not.toHaveBeenCalled();
  });
  it('checks child organization membership inside the write transaction', async () => {
    const implementation = mocks.execute.getMockImplementation()!;
    mocks.execute.mockImplementation(async (sql: string, params: unknown[]) => sql.includes('FROM children') ? [[], []] : implementation(sql, params));
    const response = await request(app).put('/api/routine').set('x-parent', 'true').send(plan());
    expect(response.status).toBe(403);
    expect(mocks.execute).toHaveBeenCalledWith(expect.stringContaining('organization_id=? FOR UPDATE'), [2, 'my-family']);
    expect(mocks.connection.rollback).toHaveBeenCalled();
    expect(mocks.execute.mock.calls.some(([sql]) => sql.includes('INSERT INTO routine_schedules'))).toBe(false);
  });
  it('rejects stale revisions without overwriting the schedule', async () => {
    const response = await request(app).put('/api/routine').set('x-parent', 'true').send({ ...plan(), revision: 0 });
    expect(response.status).toBe(409);
    expect(response.body.code).toBe('ROUTINE_REVISION_CONFLICT');
  });
  it('saves validated references in a transaction and increments revision', async () => {
    const response = await request(app).put('/api/routine').set('x-parent', 'true').send(plan());
    expect(response.status).toBe(200);
    expect(response.body.schedule.revision).toBe(2);
    expect(response.body.childId).toBe(2);
    expect(mocks.connection.commit).toHaveBeenCalled();
    expect(mocks.execute).toHaveBeenCalledWith(expect.stringContaining('FROM tasks WHERE child_id=?'), [2, 'comer-almuerzo']);
    expect(mocks.execute).toHaveBeenCalledWith(expect.stringContaining('AND id IN'), ['pantallas', 'premios']);
  });
  it('blocks advancing a shop before pending tasks, then records a skipped visit', async () => {
    expect((await request(app).post('/api/routine/blocks/descanso/advance').send({ action: 'skipped' })).status).toBe(409);
    events = [{ task_id: 'comer-almuerzo', action: 'complete' }];
    const response = await request(app).post('/api/routine/blocks/descanso/advance').send({ action: 'skipped' });
    expect(response.status).toBe(200);
    expect(response.body.completedBlockIds).toContain('descanso');
    expect(response.body.shopAccess[0].categoryIds).toEqual(['premios']);
    expect(debits()).toHaveLength(0);
  });
});

describe('direct reward redemption gate', () => {
  // El horario solo restringe los canjes hechos desde /horario (cabecera x-routine-mode).
  const fromRoutine = (path: string) => request(app).post(path).set('x-routine-mode', '1').send({});
  it('cannot buy a shop category through the API while its block is locked', async () => {
    const response = await fromRoutine('/api/rewards/locked-reward/redeem');
    expect(response.status).toBe(409);
    expect(response.body.code).toBe('ROUTINE_SHOP_CLOSED');
    expect(debits()).toHaveLength(0);
  });
  it('denies a category after its shop block was advanced', async () => {
    events = [{ task_id: 'comer-almuerzo', action: 'complete' }]; advances = [{ block_id: 'descanso' }];
    const response = await fromRoutine('/api/rewards/wrong-category/redeem');
    expect(response.status).toBe(409);
    expect(debits()).toHaveLength(0);
  });
  it('permits the current category and rechecks the schedule before debit', async () => {
    events = [{ task_id: 'comer-almuerzo', action: 'complete' }];
    const response = await fromRoutine('/api/rewards/current-category/redeem');
    expect(response.status).toBe(200);
    expect(debits()).toHaveLength(1);
    // 1 lectura del candado de tienda (dentro de la sección exclusiva, justo antes
    // del débito) y 1 del resolver de tareas iCalendar.
    expect(mocks.execute.mock.calls.filter(([sql]) => sql.includes('FROM routine_schedules'))).toHaveLength(2);
  });
  it('vista clásica (sin cabecera): no se bloquea aunque el bloque de tienda esté cerrado', async () => {
    const response = await request(app).post('/api/rewards/locked-reward/redeem').send({});
    expect(response.status).toBe(200);
    expect(debits()).toHaveLength(1);
    // Sin x-routine-mode no se consulta el candado de tienda; sí se carga el
    // horario una vez para omitir prerrequisitos vinculados a iCalendar.
    expect(mocks.execute.mock.calls.filter(([sql]) => sql.includes('FROM routine_schedules'))).toHaveLength(1);
  });
  it('desde /horario pero en un día sin bloques: no se bloquea', async () => {
    stored!.blocks.forEach(entry => { entry.daysOfWeek = [7]; }); // hoy (lunes) no hay ningún bloque
    const response = await fromRoutine('/api/rewards/no-blocks-day-reward/redeem');
    expect(response.status).toBe(200);
    expect(debits()).toHaveLength(1);
  });
  it('keeps the previous purchase behavior when the plan is disabled', async () => {
    stored!.enabled = false;
    const response = await request(app).post('/api/rewards/disabled-plan/redeem').send({});
    expect(response.status).toBe(200);
    expect(debits()).toHaveLength(1);
  });
});
