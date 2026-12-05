/**
 * useTasks Hook
 * Hook de React Query para gestionar tareas
 */
import { useQuery } from '@tanstack/react-query';
import { ApiService } from '../../core/services/api.service';
import { queryKeys } from '../../config/queryClient';
import { useAuthEnabled } from '../useAuthEnabled';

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
