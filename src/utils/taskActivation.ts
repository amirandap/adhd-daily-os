/**
 * Utilidades para manejar la lógica de activación y estado de tareas
 * Funciones centralizadas para determinar cuándo una tarea puede ser activada
 */

import type { Task } from '../models';

interface TaskActivationState {
  canActivate: boolean;
  reason: 'completed' | 'available' | 'unavailable' | 'override-needed';
  requiresOverride: boolean;
}

function getCurrentTimeStr(now: Date = new Date()): string {
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

// Controlado por el flag `enforce_task_deadline` (tabla `task_settings`, por
// niño, apagado por defecto). TaskProvider sincroniza este valor al montar
// la app vía setEnforceTaskDeadline, así isTaskInTimeWindow/isTaskOverdue
// no necesitan que cada caller (TimelineView, useTaskInteractions, MVPView)
// pase el flag manualmente.
let enforceTaskDeadline = false;

export const setEnforceTaskDeadline = (value: boolean): void => {
  enforceTaskDeadline = value;
};

/**
 * Verifica si la hora actual está dentro de la ventana de tiempo de la tarea.
 * - Sin startTime ni endTime: siempre visible
 * - startTime: no visible antes de esa hora
 * - endTime: solo bloquea si enforceTaskDeadline está activo
 */
export const isTaskInTimeWindow = (task?: Task, now: Date = new Date()): boolean => {
  if (!task) return true;
  const { startTime, endTime } = task;
  if (!startTime && !endTime) return true;

  const current = getCurrentTimeStr(now);

  if (startTime && current < startTime) return false;
  if (enforceTaskDeadline && endTime && current >= endTime) return false;
  return true;
};

/**
 * Verifica si una tarea está vencida (pasó su endTime sin completarse).
 * Solo aplica si enforceTaskDeadline está activo.
 */
export const isTaskOverdue = (task?: Task, now: Date = new Date()): boolean => {
  if (!enforceTaskDeadline || !task?.endTime || task.completed) return false;
  const current = getCurrentTimeStr(now);
  return current >= task.endTime;
};

/**
 * Determina el estado de activación de una tarea considerando solo completado y disponibilidad
 * Versión simplificada sin restricciones de tiempo
 */
export const getTaskActivationState = (
  task: Task,
  isAvailable: boolean,
  isOverridden: boolean,
  // Mantenemos el parámetro now para compatibilidad pero no lo usamos
  now: Date = new Date()
): TaskActivationState => {
  void(now); // Evitar lint error de parámetro no usado
  
  // Si está completada, siempre se puede "activar" (para ver detalles)
  if (task.completed) {
    return {
      canActivate: true,
      reason: 'completed',
      requiresOverride: false
    };
  }

  // Si no está disponible globalmente (por dependencias u otros factores)
  if (!isAvailable && !isOverridden) {
    return {
      canActivate: false,
      reason: 'unavailable',
      requiresOverride: true
    };
  }

  // Si está disponible o hay override
  return {
    canActivate: true,
    reason: 'available',
    requiresOverride: false
  };
};

/**
 * Maneja el click en una tarjeta de tarea con lógica centralizada
 */
export const handleTaskCardClick = (
  task: Task,
  isAvailable: boolean,
  isOverridden: boolean,
  onClick: () => void,
  onOverrideNeeded?: () => void,
  now: Date = new Date()
): boolean => {
  const activationState = getTaskActivationState(task, isAvailable, isOverridden, now);

  if (activationState.canActivate) {
    // Ejecutar el onClick de forma consistente
    requestAnimationFrame(() => {
      onClick();
    });
    return true;
  } else if (activationState.requiresOverride && onOverrideNeeded) {
    // Si requiere override, mostrar modal de contraseña
    onOverrideNeeded();
    return false;
  }

  // No hacer nada para otros casos
  return false;
};

/**
 * Función utilitaria para activar una tarea después de un override exitoso
 */
export const activateTaskAfterOverride = (onClick: () => void): void => {
  onClick();
};