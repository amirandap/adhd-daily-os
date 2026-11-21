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
    staleTime: 1000 * 60, // La aplicabilidad depende del calendario del día.
    refetchInterval: 1000 * 60, // Refrescar también cuando el calendario cambia sin editar tareas.
    enabled, // no dispares /api/tasks sin sesión (evita 401 en browsers nuevos)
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
