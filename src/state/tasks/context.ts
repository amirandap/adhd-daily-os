/**
 * TaskContext
 * Define el contexto para acceso global a tareas
 */

import { createContext } from 'react';
import type { TaskContextType } from './taskTypes';

// Crear el contexto de tareas
export const TaskContext = createContext<TaskContextType | null>(null);