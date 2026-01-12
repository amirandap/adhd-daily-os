/**
 * TaskService.ts
 * Servicio para manejar la lógica de las tareas
 */

import { isTaskInTimeWindow, isTaskOverdue, getTaskActivationState, handleTaskCardClick, activateTaskAfterOverride } from '../utils/taskActivation';
import type { Task } from '../models';

/**
 * Servicio que encapsula la lógica relacionada con la activación y estado de tareas
 */
export const TaskActivationService = {
  /**
   * Verifica si una tarea está dentro de su ventana de tiempo
   */
  isTaskInTimeWindow,

  /**
   * Verifica si una tarea está vencida por tiempo
   */
  isTaskOverdue,

  /**
   * Determina el estado de activación de una tarea
   */
  getTaskActivationState,

  /**
   * Maneja el click en una tarjeta de tarea con lógica centralizada
   */
  handleTaskCardClick,

  /**
   * Activa una tarea después de un override exitoso
   */
  activateTaskAfterOverride,
  
  /**
   * Determina si una tarea se puede completar basado en su estado
   * y ventana de tiempo
   */
  canCompleteTask(task: Task, isOverridden: boolean = false): boolean {
    // Verificar si está en ventana de tiempo o si hay override
    if (isOverridden) return true;
    
    // Si no tiene restricción de tiempo, siempre está disponible
    if (!task.startTime && !task.endTime) return true;
    
    return this.isTaskInTimeWindow();
  },
  
  /**
   * Formatea el rango de tiempo de una tarea para mostrar
   */
  formatTaskTimeRange(task: Task): string {
    if (!task.startTime && !task.endTime) {
      return 'Todo el día';
    }
    
    if (task.startTime && task.endTime) {
      return `${task.startTime} - ${task.endTime}`;
    }
    
    if (task.startTime) {
      return `Después de ${task.startTime}`;
    }
    
    if (task.endTime) {
      return `Antes de ${task.endTime}`;
    }
    
    return '';
  },
  
  /**
   * Verifica si una tarea está activa en el día actual
   * basado en el campo daysOfWeek
   */
  isTaskActiveToday(task: Task): boolean {
    // Si no tiene días especificados, está activa todos los días
    if (!task.daysOfWeek) return true;
    
    const today = new Date().getDay();
    // Convertir 0 (domingo) a 7 para consistencia con la BD
    const adjustedDay = today === 0 ? 7 : today;
    
    // daysOfWeek es una cadena como '1,3,5' que representa lunes, miércoles, viernes
    return task.daysOfWeek.split(',').includes(adjustedDay.toString());
  }
};