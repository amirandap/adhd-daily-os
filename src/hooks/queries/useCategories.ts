/**
 * useCategories Hook
 * Hook de React Query para gestionar categorías de tareas
 */
import { useQuery } from '@tanstack/react-query';
import { ApiService } from '../../core/services/api.service';
import { queryKeys } from '../../config/queryClient';

/**
 * Hook para obtener todas las categorías
 */
export function useCategories() {
  return useQuery({
    queryKey: queryKeys.categories,
    queryFn: () => ApiService.Categories.getAll(),
    staleTime: 1000 * 60 * 10, // 10 minutos - las categorías raramente cambian
    gcTime: 1000 * 60 * 60, // 1 hora en cache
  });
}

/**
 * Hook para obtener las categorías de tipo task_type (rutinas/incentivos)
 */
export function useTaskCategories() {
  return useQuery({
    queryKey: [...queryKeys.categories, 'task_type'] as const,
    queryFn: () => ApiService.Categories.getTaskTypes(),
    staleTime: 1000 * 60 * 10,
    gcTime: 1000 * 60 * 60,
  });
}
