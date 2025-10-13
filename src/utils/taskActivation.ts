/**
 * Utilidades para manejar la lógica de activación y estado de tareas
 * Funciones centralizadas para determinar cuándo una tarea puede ser activada
 * Versión simplificada sin manejo de horarios
 */

interface Task {
  id: string;
  name: string;
  description: string;
  skill: string;
  coins: number;
  completed: boolean;
  emoji?: string;
  // Se mantienen las propiedades para compatibilidad pero no se utilizan
  startTime?: string;
  endTime?: string;
  bonusTime?: number;
}

interface TaskActivationState {
  canActivate: boolean;
  reason: 'completed' | 'available' | 'unavailable' | 'override-needed';
  requiresOverride: boolean;
}

// Eliminadas funciones relacionadas con horarios
// Estas implementaciones simuladas siempre devuelven valores que permiten
// que las tareas estén disponibles sin restricciones de tiempo

/**
 * Función simplificada que siempre devuelve true
 * Eliminada funcionalidad de ventana de tiempo
 */
export const isTaskInTimeWindow = (): boolean => {
  // Siempre disponible sin restricción de horario
  return true;
};

/**
 * Función simplificada que siempre devuelve false
 * Eliminada funcionalidad de vencimiento por tiempo
 */
export const isTaskOverdue = (): boolean => {
  // Nunca está vencida por tiempo
  return false;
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
  // Usar requestAnimationFrame para asegurar que el estado se actualice
  requestAnimationFrame(() => {
    setTimeout(() => {
      onClick();
    }, 100);
  });
};