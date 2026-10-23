import { describe, expect, it } from 'vitest';
import { routineScheduleSchema, getRoutineShopAccess, hasRoutineBlocksToday } from '../src/services/routine.js';

const base = { enabled: true, name: 'Rutina', timeZone: 'America/Santo_Domingo', revision: 1 };
const everyDay = [1, 2, 3, 4, 5, 6, 7];
const incentive = { id: 'inc', kind: 'incentive', title: 'Antes de dormir', categoryIds: ['antes-de-dormir'], daysOfWeek: everyDay, startTime: '20:00', endTime: '20:45' };
const shop = { id: 'shop', kind: 'shop', title: 'Tienda', categoryIds: ['premios'], daysOfWeek: everyDay, startTime: '14:00', endTime: '15:00' };

// 2026-10-21 18:00 UTC = 14:00 en Santo Domingo (UTC-4), dentro de la tienda
const NOW = new Date('2026-10-21T18:00:00Z');

describe('bloques de incentivos en el Horario', () => {
  it('acepta un bloque de incentivos con categorías', () => {
    expect(routineScheduleSchema.safeParse({ ...base, blocks: [incentive] }).success).toBe(true);
  });

  it('exige al menos una categoría y no admite tarea ni calendario', () => {
    const noCategories = routineScheduleSchema.safeParse({ ...base, blocks: [{ ...incentive, categoryIds: [] }] });
    const withTask = routineScheduleSchema.safeParse({ ...base, blocks: [{ ...incentive, taskId: 'x' }] });

    expect(noCategories.success).toBe(false);
    expect(withTask.success).toBe(false);
  });

  it('un bloque de incentivos antes de la tienda no cierra el acceso a la tienda', () => {
    const schedule = routineScheduleSchema.parse({ ...base, blocks: [{ ...incentive, startTime: '13:00', endTime: '23:00' }, shop] });

    const access = getRoutineShopAccess(schedule, [], [], NOW);

    expect(access.map(entry => entry.blockId)).toEqual(['shop']);
  });

  it('un día con solo bloques de incentivos no cuenta como día con rutina', () => {
    const schedule = routineScheduleSchema.parse({ ...base, blocks: [incentive] });

    expect(hasRoutineBlocksToday(schedule, NOW)).toBe(false);
  });

  it('acepta apertura anticipada solo en bloques de incentivos', () => {
    const ok = routineScheduleSchema.safeParse({ ...base, blocks: [{ ...incentive, earlyUnlock: true }] });
    const inShop = routineScheduleSchema.safeParse({ ...base, blocks: [{ ...shop, earlyUnlock: true }] });

    expect(ok.success).toBe(true);
    expect(inShop.success).toBe(false);
  });
});
