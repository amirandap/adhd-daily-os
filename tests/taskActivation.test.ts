/**
 * Tests de `src/utils/taskActivation.ts`.
 *
 * Es la lógica que decide si Chichi PUEDE tocar una tarjeta de tarea. Un
 * bug acá no rompe la pantalla: simplemente deja tareas inertes o vencidas
 * sin que nadie entienda por qué. El flag `enforceTaskDeadline` es estado
 * de módulo (lo sincroniza TaskProvider desde la DB por niño), así que cada
 * test lo fija explícitamente.
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  setEnforceTaskDeadline,
  isTaskInTimeWindow,
  isTaskOverdue,
  getTaskActivationState,
  handleTaskCardClick,
} from '../src/utils/taskActivation';
import type { Task } from '../src/models';

const task = (over: Partial<Task> = {}): Task =>
  ({
    id: 't1',
    name: 'Cepillarse los dientes',
    completed: false,
    ...over,
  }) as Task;

/** 26/08/2026 14:30 hora local — el helper compara strings "HH:MM" locales. */
const at = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return new Date(2026, 7, 26, h, m, 0);
};

beforeEach(() => {
  setEnforceTaskDeadline(false); // el default real: el toggle está apagado
});

describe('isTaskInTimeWindow', () => {
  it('una tarea sin horarios siempre está disponible', () => {
    expect(isTaskInTimeWindow(task(), at('03:00'))).toBe(true);
  });

  it('devuelve true cuando no hay tarea (llamada defensiva)', () => {
    expect(isTaskInTimeWindow(undefined, at('03:00'))).toBe(true);
  });

  it('oculta la tarea antes de su startTime', () => {
    expect(isTaskInTimeWindow(task({ startTime: '07:00' }), at('06:59'))).toBe(false);
  });

  it('la muestra exactamente en su startTime (borde inclusivo)', () => {
    expect(isTaskInTimeWindow(task({ startTime: '07:00' }), at('07:00'))).toBe(true);
  });

  it('con el toggle APAGADO, el endTime no bloquea nada', () => {
    // Default de producción: la fecha límite no debe dejar a Chichi fuera.
    setEnforceTaskDeadline(false);
    expect(isTaskInTimeWindow(task({ endTime: '08:00' }), at('23:00'))).toBe(true);
  });

  it('con el toggle ENCENDIDO, el endTime sí bloquea', () => {
    setEnforceTaskDeadline(true);
    expect(isTaskInTimeWindow(task({ endTime: '08:00' }), at('08:00'))).toBe(false);
    expect(isTaskInTimeWindow(task({ endTime: '08:00' }), at('07:59'))).toBe(true);
  });

  it('respeta la ventana completa start–end con el toggle encendido', () => {
    setEnforceTaskDeadline(true);
    const t = task({ startTime: '07:00', endTime: '08:00' });
    expect(isTaskInTimeWindow(t, at('06:30'))).toBe(false);
    expect(isTaskInTimeWindow(t, at('07:30'))).toBe(true);
    expect(isTaskInTimeWindow(t, at('08:30'))).toBe(false);
  });
});

describe('isTaskOverdue', () => {
  it('nunca marca vencido con el toggle apagado', () => {
    setEnforceTaskDeadline(false);
    expect(isTaskOverdue(task({ endTime: '08:00' }), at('23:00'))).toBe(false);
  });

  it('marca vencida una tarea sin completar pasada su hora', () => {
    setEnforceTaskDeadline(true);
    expect(isTaskOverdue(task({ endTime: '08:00' }), at('09:00'))).toBe(true);
  });

  it('una tarea YA COMPLETADA nunca está vencida', () => {
    setEnforceTaskDeadline(true);
    expect(isTaskOverdue(task({ endTime: '08:00', completed: true }), at('09:00'))).toBe(false);
  });

  it('una tarea sin endTime nunca está vencida', () => {
    setEnforceTaskDeadline(true);
    expect(isTaskOverdue(task(), at('23:59'))).toBe(false);
  });
});

describe('getTaskActivationState', () => {
  it('una tarea completada siempre se puede abrir (para ver el detalle)', () => {
    const state = getTaskActivationState(task({ completed: true }), false, false);
    expect(state).toEqual({ canActivate: true, reason: 'completed', requiresOverride: false });
  });

  it('una tarea no disponible pide override de papá', () => {
    const state = getTaskActivationState(task(), false, false);
    expect(state.canActivate).toBe(false);
    expect(state.requiresOverride).toBe(true);
  });

  it('el override de papá desbloquea una tarea no disponible', () => {
    const state = getTaskActivationState(task(), false, true);
    expect(state.canActivate).toBe(true);
    expect(state.reason).toBe('available');
  });

  it('una tarea disponible se activa sin override', () => {
    const state = getTaskActivationState(task(), true, false);
    expect(state).toEqual({ canActivate: true, reason: 'available', requiresOverride: false });
  });
});

describe('handleTaskCardClick', () => {
  beforeEach(() => {
    // El handler difiere el onClick a un frame; en Node no hay rAF.
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      cb(0);
      return 0;
    });
  });

  it('ejecuta el onClick de una tarea disponible', () => {
    const onClick = vi.fn();
    const result = handleTaskCardClick(task(), true, false, onClick);

    expect(result).toBe(true);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('pide el override en vez de ejecutar el onClick de una tarea bloqueada', () => {
    const onClick = vi.fn();
    const onOverrideNeeded = vi.fn();

    const result = handleTaskCardClick(task(), false, false, onClick, onOverrideNeeded);

    expect(result).toBe(false);
    expect(onClick).not.toHaveBeenCalled();
    expect(onOverrideNeeded).toHaveBeenCalledTimes(1);
  });

  it('no hace nada si la tarea está bloqueada y no hay handler de override', () => {
    const onClick = vi.fn();

    const result = handleTaskCardClick(task(), false, false, onClick);

    expect(result).toBe(false);
    expect(onClick).not.toHaveBeenCalled();
  });
});
