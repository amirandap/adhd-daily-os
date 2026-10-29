import { describe, it, expect } from 'vitest';
import { buildTimelineTasks, buildIncentiveBlockTasks, isIncentiveInBlock, pickScrollTarget } from '../src/utils/timelineTasks';
import type { Task } from '../src/models/interfaces';
import type { TimelineTask } from '../src/utils/timelineTasks';

const task = (id: string, startTime?: string, endTime?: string): Task =>
  ({ id, name: id, startTime, endTime } as Task);

const always = () => true;

describe('buildTimelineTasks', () => {
  it('incluye TODA la ruta del día, también lo que cae después de la hora actual', () => {
    // Regresión: el timeline reutilizaba la lista de la vista de tarjetas, que
    // solo deja ~12 rutinas "en ventana" y cortaba la ruta después del almuerzo.
    const morning = Array.from({ length: 12 }, (_, i) => task(`m${i}`, `07:${String(i).padStart(2, '0')}`, '08:30'));
    const afternoon = [task('tarea', '15:15', '17:30'), task('cena', '18:00', '18:30'), task('dormir', '20:00', '20:25')];

    const ids = buildTimelineTasks([...morning, ...afternoon], {}, always).map(t => t.id);

    expect(ids).toEqual([...morning.map(t => t.id), 'tarea', 'cena', 'dormir']);
  });

  it('excluye tareas sin horario y las que no tocan hoy', () => {
    const tasks = [task('con-hora', '07:00'), task('sin-hora'), task('otro-dia', '09:00')];

    const ids = buildTimelineTasks(tasks, {}, t => t.id !== 'otro-dia').map(t => t.id);

    expect(ids).toEqual(['con-hora']);
  });

  it('marca como completadas las del progreso de hoy', () => {
    const result = buildTimelineTasks(
      [task('a', '07:00'), task('b', '08:00')],
      { a: { completed: true } },
      always,
    );

    expect(result.map(t => [t.id, t.completed])).toEqual([['a', true], ['b', false]]);
  });

  it('ordena por hora de inicio y usa la de fin si no hay inicio', () => {
    const ids = buildTimelineTasks(
      [task('tarde', '15:00'), task('solo-fin', undefined, '09:00'), task('temprano', '07:00')],
      {},
      always,
    ).map(t => t.id);

    expect(ids).toEqual(['temprano', 'solo-fin', 'tarde']);
  });
});

describe('tareas de incentivo con categoría', () => {
  const incentive = (id: string, timeSlotId?: string, startTime?: string): Task =>
    ({ id, name: id, taskTypeId: 'incentivos', timeSlotId, startTime } as Task);

  it('una tarea de incentivo con categoría no es un paso de la ruta', () => {
    const tasks = [task('rutina', '07:00'), incentive('conexus', 'antes-de-dormir', '15:30'), incentive('suelta', undefined, '16:00')];

    expect(buildTimelineTasks(tasks, {}, always).map(t => t.id)).toEqual(['rutina', 'suelta']);
  });

  it('isIncentiveInBlock exige tipo incentivo y categoría', () => {
    expect(isIncentiveInBlock({ taskTypeId: 'incentivos', timeSlotId: 'x' })).toBe(true);
    expect(isIncentiveInBlock({ taskTypeId: 'incentivos', timeSlotId: null })).toBe(false);
    expect(isIncentiveInBlock({ taskTypeId: 'rutinas', timeSlotId: 'x' })).toBe(false);
  });

  it('buildIncentiveBlockTasks devuelve solo las de bloque, con su estado de hoy', () => {
    const tasks = [task('rutina', '07:00'), incentive('conexus', 'antes-de-dormir'), incentive('mesa', 'antes-de-dormir')];

    const result = buildIncentiveBlockTasks(tasks, { mesa: { completed: true } }, always);

    expect(result.map(t => [t.id, t.completed])).toEqual([['conexus', false], ['mesa', true]]);
  });
});

describe('pickScrollTarget', () => {
  const t = (id: string, endTime?: string, completed = false) =>
    ({ id, name: id, endTime, completed } as unknown as TimelineTask);

  it('brinca la pendiente cuya ventana ya cerró y apunta a la siguiente abierta', () => {
    const tasks = [t('a', '08:00', true), t('b', '09:00'), t('c', '12:00')];
    expect(pickScrollTarget(tasks, '10:00')?.id).toBe('c');
  });

  it('si la ventana sigue abierta, apunta a esa pendiente', () => {
    expect(pickScrollTarget([t('b', '09:00'), t('c', '12:00')], '08:30')?.id).toBe('b');
  });

  it('con todas cerradas o hechas, apunta a la última de la ruta', () => {
    expect(pickScrollTarget([t('b', '09:00'), t('c', '12:00', true)], '13:00')?.id).toBe('c');
  });

  it('una tarea sin hora de fin nunca se brinca', () => {
    expect(pickScrollTarget([t('x')], '23:00')?.id).toBe('x');
  });
});
