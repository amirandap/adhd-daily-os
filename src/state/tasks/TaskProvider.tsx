/**
 * TaskProvider
 * Provee el contexto de tareas a la aplicación usando useState nativo (simplificado)
 * 
 * IMPORTANTE: Todas las fechas se manejan en UTC.
 * La conversión a hora local es solo para display y se hace en los componentes.
 */

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import type { ReactNode } from 'react';

import { TaskContext } from './context';
import type { TaskContextType } from './taskTypes';
import type { DifficultyFeedback, Task, ProgressRecord } from '../../models/interfaces';
import { ApiService } from '../../core/services';
import { rewardEvents } from '../../context/rewardEvents';
import { getTodayLocal } from '../../utils/dateUtils';

interface TaskProviderProps {
  children: ReactNode;
}

/**
 * Componente proveedor para el contexto de tareas
 */
export const TaskProvider: React.FC<TaskProviderProps> = ({ children }) => {
  // Estados simples con useState
  const [tasks, setTasks] = useState<Task[]>([]);
  const [todayProgress, setTodayProgress] = useState<Record<string, ProgressRecord>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  
  // Filtros (opcionales - si no se usan en MVPView, se pueden eliminar después)
  const [filters, setFilters] = useState({
    category: undefined as string | undefined,
    searchQuery: '',
    showCompleted: true,
    sortBy: 'time' as 'time' | 'name' | 'coins'
  });
  
  // Cargar tareas
  const fetchTasks = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const fetchedTasks = await ApiService.Tasks.getAll();
      setTasks(fetchedTasks);
    } catch (error) {
      console.error('Error fetching tasks:', error);
      setError(error instanceof Error ? error.message : 'Error al cargar tareas');
    } finally {
      setLoading(false);
    }
  }, []);

  // Cargar progreso (filtrando por fecha local en el cliente)
  const fetchProgress = useCallback(async () => {
    try {
      // Get ALL progress records (without date filter) to handle timezone properly
      const progress = await ApiService.Progress.getAll();
      const today = getTodayLocal(); // Get today's date in LOCAL timezone
      
      // Filter progress to only include records from today (in local timezone)
      const todayProgress = progress.filter(record => {
        if (!record.completedAt) return false;
        
        // Convert UTC timestamp to local date
        const completedDate = new Date(record.completedAt);
        const localDateStr = completedDate.getFullYear() + '-' + 
                            String(completedDate.getMonth() + 1).padStart(2, '0') + '-' +
                            String(completedDate.getDate()).padStart(2, '0');
        
        return localDateStr === today;
      });
      
      // Convertir array a objeto mapeado por taskId
      const progressMap = todayProgress.reduce((acc, record) => {
        acc[record.taskId] = record;
        return acc;
      }, {} as Record<string, ProgressRecord>);
      
      setTodayProgress(progressMap);
    } catch (error) {
      console.error('Error fetching progress:', error);
    }
  }, []);

  // Completar una tarea
  const completeTask = useCallback(async (
    taskId: string,
    difficultyFeedback?: DifficultyFeedback
  ) => {
    // Actualización optimista
    setTodayProgress(prev => ({
      ...prev,
      [taskId]: {
        ...prev[taskId],
        taskId,
        completed: true,
        completedAt: new Date().toISOString(),
        coinsEarned: tasks.find(t => t.id === taskId)?.coins || 0,
        difficultyFeedback
      } as ProgressRecord
    }));
    
    try {
      // Obtener las monedas que debería ganar por esta tarea
      const taskCoins = tasks.find(t => t.id === taskId)?.coins || 1;
      const result = await ApiService.Tasks.complete(taskId, taskCoins, difficultyFeedback);
      
      if (result.error) {
        throw new Error(result.error);
      }
      
      if (!result.data) {
        throw new Error('No se recibió respuesta del servidor');
      }
      
      // Actualizar con datos reales del servidor
      setTodayProgress(prev => ({
        ...prev,
        [taskId]: result.data!
      }));
      
      // Notificar a otros contextos
      rewardEvents.emit();
      
      return result.data;
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Error al completar tarea';
      console.error(`Error completing task ${taskId}:`, error);
      
      // Si la tarea ya está completada, sincronizar con servidor
      if (errorMessage.includes('already completed')) {
        console.log('⚠️ Tarea ya completada, sincronizando...');
        await fetchProgress();
        return todayProgress[taskId];
      }
      
      // Revertir actualización optimista en caso de error
      setTodayProgress(prev => {
        const newProgress = { ...prev };
        delete newProgress[taskId];
        return newProgress;
      });
      
      throw error;
    }
  }, [tasks, todayProgress, fetchProgress]);

  // Descompletar una tarea (usando fecha LOCAL)
  const uncompleteTask = useCallback(async (taskId: string) => {
    // Actualización optimista: eliminar de todayProgress
    setTodayProgress(prev => {
      const newProgress = { ...prev };
      delete newProgress[taskId];
      return newProgress;
    });
    
    try {
      const today = getTodayLocal(); // Get today's date in LOCAL timezone
      await ApiService.Progress.uncompleteTask(taskId, today);
      
      // Notificar a otros contextos
      rewardEvents.emit();
    } catch (error) {
      console.error(`Error uncompleting task ${taskId}:`, error);
      
      // Revertir: volver a agregar a todayProgress
      await fetchProgress();
      throw error;
    }
  }, [fetchProgress]);

  // Toggle de tarea: completa si está disponible, descompleta si ya está completada
  const toggleTask = useCallback(async (
    taskId: string,
    difficultyFeedback?: DifficultyFeedback
  ) => {
    const isCompleted = todayProgress[taskId]?.completed || false;
    
    if (isCompleted) {
      return await uncompleteTask(taskId);
    } else {
      return await completeTask(taskId, difficultyFeedback);
    }
  }, [todayProgress, completeTask, uncompleteTask]);

  // Actualizar tareas y progreso al cargar
  useEffect(() => {
    fetchTasks();
    fetchProgress();
  }, [fetchTasks, fetchProgress]);

  // Funciones de filtrado (si se usan)
  const setCategoryFilter = useCallback((category?: string) => {
    setFilters(prev => ({ ...prev, category }));
  }, []);

  const setSearchQuery = useCallback((query: string) => {
    setFilters(prev => ({ ...prev, searchQuery: query }));
  }, []);

  const toggleShowCompleted = useCallback(() => {
    setFilters(prev => ({ ...prev, showCompleted: !prev.showCompleted }));
  }, []);

  const setSortMethod = useCallback((method: 'time' | 'name' | 'coins') => {
    setFilters(prev => ({ ...prev, sortBy: method }));
  }, []);

  // Tareas filtradas (useMemo para optimización)
  const filteredTasks = useMemo(() => {
    // Safety check: ensure tasks is an array
    if (!Array.isArray(tasks)) {
      console.error('Tasks is not an array:', tasks);
      return [];
    }
    
    return tasks
      // Filtrar por categoría
      .filter(task => !filters.category || task.skill === filters.category)
      
      // Filtrar por búsqueda
      .filter(task => {
        if (!filters.searchQuery) return true;
        const query = filters.searchQuery.toLowerCase();
        return (
          task.name.toLowerCase().includes(query) ||
          (task.description || '').toLowerCase().includes(query)
        );
      })
      
      // Filtrar completadas si es necesario
      .filter(task => {
        if (filters.showCompleted) return true;
        const isCompleted = todayProgress[task.id]?.completed || false;
        return !isCompleted;
      })
      
      // Ordenar según el criterio seleccionado
      .sort((a, b) => {
        switch (filters.sortBy) {
          case 'time':
            // Ordenar por hora de inicio, luego por orden
            if (a.startTime && b.startTime) {
              return a.startTime.localeCompare(b.startTime);
            } else if (a.startTime) {
              return -1;
            } else if (b.startTime) {
              return 1;
            }
            return (a.order || 0) - (b.order || 0);
            
          case 'name':
            return a.name.localeCompare(b.name);
            
          case 'coins':
            return (b.coins || 0) - (a.coins || 0);
            
          default:
            return (a.order || 0) - (b.order || 0);
        }
      });
  }, [tasks, filters, todayProgress]);

  // Obtener una tarea por su ID
  const getTaskById = useCallback(
    (taskId: string) => {
      return tasks.find(t => t.id === taskId);
    },
    [tasks]
  );

  // Verificar si una tarea está completada
  const isTaskCompleted = useCallback(
    (taskId: string) => {
      return !!todayProgress[taskId]?.completed;
    },
    [todayProgress]
  );

  // Obtener el registro de progreso de una tarea
  const getTaskProgress = useCallback(
    (taskId: string) => {
      return todayProgress[taskId];
    },
    [todayProgress]
  );
  
  // Construir el estado para compatibilidad con código existente
  const state = useMemo(() => ({
    tasks,
    filteredTasks,
    loading,
    error,
    todayProgress,
    filters
  }), [tasks, filteredTasks, loading, error, todayProgress, filters]);

  // Construir el valor del contexto
  const contextValue: TaskContextType = useMemo(() => ({
    state,
    fetchTasks,
    completeTask,
    uncompleteTask,
    toggleTask,
    setCategoryFilter,
    setSearchQuery,
    toggleShowCompleted,
    setSortMethod,
    getTaskById,
    isTaskCompleted,
    getTaskProgress
  }), [
    state, 
    fetchTasks,
    completeTask,
    uncompleteTask,
    toggleTask,
    setCategoryFilter, 
    setSearchQuery,
    toggleShowCompleted,
    setSortMethod,
    getTaskById,
    isTaskCompleted,
    getTaskProgress
  ]);

  return (
    <TaskContext.Provider value={contextValue}>
      {children}
    </TaskContext.Provider>
  );
};
