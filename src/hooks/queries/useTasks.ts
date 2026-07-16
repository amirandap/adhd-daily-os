/**
 * useTasks Hook
 * Hook de React Query para gestionar tareas
 */
import { useQuery } from '@tanstack/react-query';
import { ApiService } from '../../core/services/api.service';
import { queryKeys } from '../../config/queryClient';
import { useAuthEnabled } from '../useAuthEnabled';
import type { Task } from '../../models';

/**
 * Hook para obtener todas las tareas
 */
export function useTasks() {
  const enabled = useAuthEnabled();
  return useQuery({
    queryKey: queryKeys.tasks,
    queryFn: () => ApiService.Tasks.getAll(),
    staleTime: 1000 * 60 * 5, // 5 minutos - las tareas no cambian tan frecuentemente
    enabled, // no dispares /api/tasks sin sesión (evita 401 en browsers nuevos)
  });
}

/**
 * Hook para obtener una tarea específica por ID
 */
export function useTask(taskId: string) {
  return useQuery({
    queryKey: queryKeys.task(taskId),
    queryFn: () => ApiService.Tasks.getById(taskId),
    enabled: !!taskId, // Solo ejecutar si tenemos un taskId válido
  });
}

/**
 * Hook auxiliar para obtener una tarea desde el cache de todas las tareas
 * Más eficiente que hacer un query individual si ya tenemos todas las tareas cargadas
 */
export function useTaskFromCache(taskId: string): Task | undefined {
  const { data: tasks } = useTasks();
  return tasks?.find(task => task.id === taskId);
}
