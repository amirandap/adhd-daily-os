/**
 * Custom hook para usar el contexto de tareas
 */

import { useContext } from 'react';
import { TaskContext } from './context';
import type { TaskContextType } from './taskTypes';

/**
 * Hook para acceder fácilmente al contexto de tareas
 * @throws {Error} Si se usa fuera de un TaskProvider
 */
export const useTaskContext = (): TaskContextType => {
  const context = useContext(TaskContext);
  
  if (context === null) {
    throw new Error('useTaskContext debe ser usado dentro de un TaskProvider');
  }
  
  return context;
};