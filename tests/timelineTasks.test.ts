import { describe, it, expect } from 'vitest';
import { buildTimelineTasks } from '../src/utils/timelineTasks';
import type { Task } from '../src/models/interfaces';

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
