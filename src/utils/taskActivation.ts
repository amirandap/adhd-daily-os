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

/**
 * Verifica si la hora actual está dentro de la ventana de tiempo de la tarea.
 * - Sin startTime ni endTime: siempre visible
 * - Solo startTime: visible desde startTime en adelante
 * - Solo endTime: visible hasta endTime
 * - Ambos: visible solo dentro del rango
 */
export const isTaskInTimeWindow = (task?: Task, now: Date = new Date()): boolean => {
  if (!task) return true;
  const { startTime, endTime } = task;
  if (!startTime && !endTime) return true;

  const current = getCurrentTimeStr(now);

  if (startTime && endTime) return current >= startTime && current < endTime;
  if (startTime) return current >= startTime;
  if (endTime) return current < endTime;
  return true;
};

/**
 * Verifica si una tarea está vencida (pasó su endTime sin completarse).
 */
export const isTaskOverdue = (task?: Task, now: Date = new Date()): boolean => {
  if (!task?.endTime || task.completed) return false;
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