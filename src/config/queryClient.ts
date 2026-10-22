/**
 * React Query Configuration
 * Configuración centralizada del QueryClient con mejores prácticas
 */
import { QueryClient, MutationCache } from '@tanstack/react-query';
import { Logger } from '../utils/logger';
import { mutationErrorToast } from '../services/mutationErrorToast.service';

/**
 * Configuración por defecto para todas las queries
 */
const defaultQueryConfig = {
  queries: {
    // Tiempo que los datos se consideran "fresh" (sin re-fetch automático)
    staleTime: 1000 * 60 * 2, // 2 minutos
    
    // Tiempo que los datos se mantienen en cache antes de ser garbage collected
    gcTime: 1000 * 60 * 10, // 10 minutos (anteriormente cacheTime)
    
    // Re-intentos en caso de error. Un 401 no se arregla reintentando —
    // ApiService ya disparó AUTH_EXPIRED_EVENT para forzar el re-login,
    // así que insistir aquí solo genera ráfagas de requests contra un
    // token que ya sabemos que es inválido.
    retry: (failureCount: number, error: unknown) => {
      if (error instanceof Error && error.message === 'Unauthorized') return false;
      return failureCount < 2;
    },
    retryDelay: (attemptIndex: number) => Math.min(1000 * 2 ** attemptIndex, 30000),
    
    // Refetch automático en diferentes situaciones
    // refetchOnWindowFocus: deshabilitado a propósito. En tablets, cada vez
    // que el niño volvía a la app se disparaba un refetch de TODAS las queries
    // a la vez, causando un pico de CPU/red y re-renderizado masivo. Los
    // intervalos por-query (`refetchInterval`) ya mantienen los datos frescos.
    refetchOnWindowFocus: false,
    refetchOnMount: true, // Refetch al montar el componente si los datos están stale
    refetchOnReconnect: true, // Refetch cuando se recupera la conexión
    
    // No refetch en intervalo por defecto (lo configuraremos por query cuando sea necesario)
    refetchInterval: undefined,
  },
  mutations: {
    // Re-intentos para mutaciones (más conservador)
    retry: 1,
    onError: (error: Error) => {
      Logger.error('❌ Mutation error:', error);
    },
  },
};

/**
 * Instancia del QueryClient para toda la aplicación
 */
export const queryClient = new QueryClient({
  defaultOptions: defaultQueryConfig,
  // MutationCache-level onError corre para TODAS las mutations, incluso las
  // que ya definen su propio onError (rollback) — a diferencia de
  // defaultOptions.mutations.onError, que ese se pisa apenas la mutation trae
  // el suyo. Es lo que permite mostrarle al admin un error visible sin tener
  // que tocar cada useMutation uno por uno.
  mutationCache: new MutationCache({
    onError: (error, _variables, _context, mutation) => {
      if (mutation.meta?.silent) return;
      const message = error instanceof Error ? error.message : 'Ocurrió un error inesperado.';
      mutationErrorToast.notify(message);
    },
  }),
});

/**
 * Query Keys centralizados
 * Usar estos keys asegura consistencia y facilita invalidaciones
 */
export const queryKeys = {
  // Tasks
  tasks: ['tasks'] as const,
  task: (id: string) => ['tasks', id] as const,
  taskDeadlineEnforcement: ['tasks', 'deadline-enforcement'] as const,
  timelineRescroll: ['settings', 'timeline-rescroll'] as const,
  taskConsistency: ['tasks', 'consistency'] as const,

  // Progress
  progress: ['progress'] as const,
  todayProgress: ['progress', 'today'] as const,
  progressByDate: (date: string) => ['progress', date] as const,
  
  // Rewards
  rewards: ['rewards'] as const,
  reward: (id: string) => ['rewards', id] as const,
  rewardCategories: ['categories', 'time_slot'] as const,
  incentiveCategories: ['categories', 'time_slot', 'tasks'] as const,
  
  // User Stats
  userStats: ['user-stats'] as const,
  
  // Categories
  categories: ['categories'] as const,
  
  // Timeline
  timeline: ['timeline'] as const,
  timelineByDate: (date: string) => ['timeline', date] as const,
  
  // Calendar
  calendar: ['calendar'] as const,
  calendarEvents: ['calendar', 'events'] as const,
  calendarTodayEvents: ['calendar', 'events', 'today'] as const,
  calendarEventsByDate: (date: string) => ['calendar', 'events', date] as const,

  // Daily Roulette
  rouletteToday: ['roulette', 'today'] as const,

  // Profile switcher (children + parent members of the org)
  profiles: ['profiles'] as const,
} as const;

/**
 * Helper para invalidar múltiples queries relacionadas
 */
export const invalidateRelatedQueries = async (type: 'task' | 'reward' | 'all') => {
  switch (type) {
    case 'task':
      // Cuando se completa/descompleta una tarea, invalidar:
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.progress }),
        queryClient.invalidateQueries({ queryKey: queryKeys.userStats }),
        queryClient.invalidateQueries({ queryKey: queryKeys.timeline }),
        // La tira de constancia y el bonus dependen de lo completado hoy.
        queryClient.invalidateQueries({ queryKey: queryKeys.taskConsistency }),
      ]);
      break;
      
    case 'reward':
      // Cuando se redime una recompensa, invalidar:
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.userStats }),
        queryClient.invalidateQueries({ queryKey: queryKeys.timeline }),
      ]);
      break;
      
    case 'all':
      // Invalidar todo (útil en cambio de día o sync completo)
      await queryClient.invalidateQueries();
      break;
  }
};
