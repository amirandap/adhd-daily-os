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

const toLocalDateStr = (isoTimestamp: string): string => {
  const d = new Date(isoTimestamp);
  return d.getFullYear() + '-' +
    String(d.getMonth() + 1).padStart(2, '0') + '-' +
    String(d.getDate()).padStart(2, '0');
};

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
      // `today` se recalcula en cada fetch, así el polling detecta el rollover de día.
      const today = getTodayLocal();
      // El backend acota a la ventana UTC que puede contener ese día local (±1 día);
      // el filtro de abajo la reduce al día local exacto del navegador.
      const dayProgress = await ApiService.Progress.getByDate(today);

      const todayRecords = dayProgress.filter(record => {
        if (!record.completedAt) return false;
        return toLocalDateStr(record.completedAt) === today;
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
      const dayProgress = await ApiService.Progress.getByDate(date);

      const dateRecords = dayProgress.filter(record => {
        if (!record.completedAt) return false;
        return toLocalDateStr(record.completedAt) === date;
      });

      return dateRecords.reduce((acc, record) => {
        acc[record.taskId] = record;
        return acc;
      }, {} as Record<string, ProgressRecord>);
    },
    enabled: !!date,
  });
}
