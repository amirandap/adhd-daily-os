/**
 * TaskService.ts
 * Servicio para manejar la lógica de las tareas
 */

import { isTaskInTimeWindow } from '../utils/taskActivation';
import type { Task } from '../models';

/**
 * Servicio que encapsula la lógica relacionada con la activación y estado de tareas
 */
export const TaskActivationService = {
  /**
   * Determina si una tarea se puede completar basado en su estado
   * y ventana de tiempo
   */
  canCompleteTask(task: Task, isOverridden: boolean = false): boolean {
    if (isOverridden) return true;
    return isTaskInTimeWindow(task);
  },
  
  /**
   * Verifica si una tarea está activa en el día actual
   * basado en el campo daysOfWeek
   */
  isTaskActiveToday(task: Task): boolean {
    // Si no tiene días especificados, está activa todos los días
    if (task.applicableToday === false) return false;
    if (!task.daysOfWeek) return true;
    
    const today = new Date().getDay();
    // Convertir 0 (domingo) a 7 para consistencia con la BD
    const adjustedDay = today === 0 ? 7 : today;
    
    // daysOfWeek es una cadena como '1,3,5' que representa lunes, miércoles, viernes
    return task.daysOfWeek.split(',').includes(adjustedDay.toString());
  }
};