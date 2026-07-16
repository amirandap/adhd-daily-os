/**
 * useProgress Hook
 * Hook de React Query para gestionar el progreso de tareas
 */
import { useQuery } from '@tanstack/react-query';
import { ApiService } from '../../core/services/api.service';
import { queryKeys } from '../../config/queryClient';
import { useAuthEnabled } from '../useAuthEnabled';
import { getTodayLocal } from '../../utils/dateUtils';
import type { ProgressRecord } from '../../models';

/**
 * Hook para obtener todo el progreso
 */
export function useProgress() {
  return useQuery({
    queryKey: queryKeys.progress,
    queryFn: () => ApiService.Progress.getAll(),
    staleTime: 1000 * 30, // 30 segundos - el progreso cambia frecuentemente
  });
}

/**
 * Hook para obtener el progreso de hoy
 * Filtra los registros de progreso para solo incluir los de hoy
 */
export function useTodayProgress() {
  const enabled = useAuthEnabled();
  return useQuery({
    queryKey: queryKeys.todayProgress,
    enabled, // no dispares /api/progress sin sesión (evita 401 en browsers nuevos)
    queryFn: async () => {
      const allProgress = await ApiService.Progress.getAll();
      const today = getTodayLocal();
      
      // Filtrar solo los registros de hoy (en hora local)
      const todayRecords = allProgress.filter(record => {
        if (!record.completedAt) return false;
        
        const completedDate = new Date(record.completedAt);
        const localDateStr = completedDate.getFullYear() + '-' + 
                            String(completedDate.getMonth() + 1).padStart(2, '0') + '-' +
                            String(completedDate.getDate()).padStart(2, '0');
        
        return localDateStr === today;
      });
      
      // Convertir a mapa para fácil acceso por taskId
      // Los registros vienen ordenados desc (más reciente primero), 
      // así que solo guardamos el PRIMER registro de cada taskId (el más reciente).
      return todayRecords.reduce((acc, record) => {
        if (!acc[record.taskId]) {
          acc[record.taskId] = record;
        }
        return acc;
      }, {} as Record<string, ProgressRecord>);
    },
    staleTime: 1000 * 30, // 30 segundos
    // Polling cada 3 minutos: las acciones locales actualizan el cache via
    // optimistic updates; el polling solo detecta cambios desde otros
    // dispositivos (papa/mamá en otra pantalla) y rollover de día.
    refetchInterval: 1000 * 60 * 3,
    refetchOnWindowFocus: true,
  });
}

/**
 * Hook para verificar si una tarea está completada hoy
 */
export function useIsTaskCompleted(taskId: string): boolean {
  const { data: todayProgress } = useTodayProgress();
  return todayProgress?.[taskId]?.completed || false;
}

/**
 * Hook para obtener el progreso de una fecha específica
 */
export function useProgressByDate(date: string) {
  return useQuery({
    queryKey: queryKeys.progressByDate(date),
    queryFn: async () => {
      const allProgress = await ApiService.Progress.getAll();
      
      // Filtrar por fecha
      const dateRecords = allProgress.filter(record => {
        if (!record.completedAt) return false;
        
        const completedDate = new Date(record.completedAt);
        const localDateStr = completedDate.getFullYear() + '-' + 
                            String(completedDate.getMonth() + 1).padStart(2, '0') + '-' +
                            String(completedDate.getDate()).padStart(2, '0');
        
        return localDateStr === date;
      });
      
      return dateRecords.reduce((acc, record) => {
        acc[record.taskId] = record;
        return acc;
      }, {} as Record<string, ProgressRecord>);
    },
    enabled: !!date,
  });
}
