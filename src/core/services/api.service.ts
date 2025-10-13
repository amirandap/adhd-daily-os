/**
 * API Service
 * Servicio centralizado para todas las interacciones con la API backend.
 * Implementa patrón de diseño Singleton para asegurar una única instancia.
 */
import type { 
  Task, 
  // ExtraTask, // DEPRECATED: Ya no se usa (2025-01-13)
  Reward,
  RewardCategory,
  ProgressRecord, 
  UserStats, 
  TimelineEvent,
  CompleteTaskDTO,
  RedeemRewardDTO,
  // AddExtraCoinsDTO, // DEPRECATED: Ya no se usa (2025-01-13)
  ApiResponse 
} from '../../models';
import { environment } from '../config/environment';
import { Logger } from '../utils/logger';

class ApiServiceClass {
  private readonly baseUrl: string = environment.apiUrl;
  private static instance: ApiServiceClass;
  
  private constructor() {
    // Constructor privado para asegurar patrón Singleton
  }
  
  public static getInstance(): ApiServiceClass {
    if (!ApiServiceClass.instance) {
      ApiServiceClass.instance = new ApiServiceClass();
    }
    return ApiServiceClass.instance;
  }
  
  /**
   * Maneja errores de la API de forma centralizada
   */
  private handleError(error: unknown, endpoint: string): never {
    const errorMessage = error instanceof Error ? error.message : 'Error desconocido en la API';
    Logger.error(`API Error [${endpoint}]:`, error);
    throw new Error(errorMessage);
  }
  
  /**
   * Método genérico para peticiones GET
   */
  public async get<T>(endpoint: string): Promise<T> {
    try {
      const response = await fetch(`${this.baseUrl}${endpoint}`);
      
      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.error || `Error ${response.status}: ${response.statusText}`);
      }
      
      return await response.json() as T;
    } catch (error) {
      return this.handleError(error, endpoint);
    }
  }
  
  /**
   * Método genérico para peticiones POST
   */
  public async post<T, R = unknown>(endpoint: string, data: R): Promise<T> {
    try {
      const response = await fetch(`${this.baseUrl}${endpoint}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(data),
      });
      
      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.error || `Error ${response.status}: ${response.statusText}`);
      }
      
      return await response.json() as T;
    } catch (error) {
      return this.handleError(error, endpoint);
    }
  }
  
  /**
   * Método genérico para peticiones PUT
   */
  public async put<T, R = unknown>(endpoint: string, data: R): Promise<T> {
    try {
      const response = await fetch(`${this.baseUrl}${endpoint}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(data),
      });
      
      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.error || `Error ${response.status}: ${response.statusText}`);
      }
      
      return await response.json() as T;
    } catch (error) {
      return this.handleError(error, endpoint);
    }
  }
  
  /**
   * Método genérico para peticiones DELETE
   */
  public async delete<T>(endpoint: string): Promise<T> {
    try {
      const response = await fetch(`${this.baseUrl}${endpoint}`, {
        method: 'DELETE',
      });
      
      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.error || `Error ${response.status}: ${response.statusText}`);
      }
      
      return await response.json() as T;
    } catch (error) {
      return this.handleError(error, endpoint);
    }
  }
}

// Instancia del servicio API (singleton)
export const ApiClient = ApiServiceClass.getInstance();

/**
 * Servicios específicos para cada entidad
 * Implementan el patrón Repository para acceso a datos
 */

// Repositorio de tareas
export const TaskRepository = {
  /**
   * Obtiene todas las tareas
   */
  getAll: async (): Promise<Task[]> => {
    return ApiClient.get<Task[]>('/api/tasks');
  },
  
  /**
   * Obtiene una tarea por su ID
   */
  getById: async (id: string): Promise<Task> => {
    return ApiClient.get<Task>(`/api/tasks/${id}`);
  },
  
  /**
   * Completa una tarea
   */
  complete: async (
    taskId: string, 
    difficultyFeedback?: 'angry' | 'neutral' | 'happy',
    coinsEarned: number = 1
  ): Promise<ApiResponse<ProgressRecord>> => {
    const response = await ApiClient.post<ApiResponse<ProgressRecord>, CompleteTaskDTO>('/api/progress', {
      taskId,
      coinsEarned,
      difficultyFeedback
    });
    
    // Si la respuesta no incluye datos de progreso pero fue exitosa, construimos un objeto de progreso
    if (!response.error && !response.data) {
      Logger.info('Construyendo datos de progreso a partir de la respuesta:', response);
      
      // Obtener estadísticas actualizadas
      const stats = await StatsRepository.getUserStats();
      
      return {
        ...response,
        data: {
          taskId,
          completed: true,
          completedAt: new Date().toISOString(),
          coinsEarned,
          difficultyFeedback,
          stats: {
            totalCoins: stats.totalCoins,
            tasksCompleted: stats.completedTasks || stats.tasksCompleted,
            availableCoins: stats.availableCoins
          }
        }
      };
    }
    
    return response;
  },
  
  /*
  // DEPRECATED: addExtraCoins ya no se usa (2025-01-13)
  // Usar: completeTask con un task que tenga taskTypeId = 'incentivos'
  addExtraCoins: async (extraTaskId: string, coinsEarned: number = 1): Promise<ApiResponse<UserStats>> => {
    const response = await ApiClient.post<ApiResponse<UserStats>, AddExtraCoinsDTO>('/api/progress/extra', {
      extraTaskId,
      coinsEarned
    });
    
    return response;
  },
  */
};

/*
// ============================================================================
// DEPRECATED: ExtraTaskRepository ya no se usa (2025-01-13)
// ============================================================================
// Los extra_tasks ahora son tasks con taskTypeId = 'incentivos'
// Usar: TaskRepository.getAll() y filtrar por taskTypeId
// 
// Código original comentado para referencia:
//
// export const ExtraTaskRepository = {
//   getAll: async (): Promise<ExtraTask[]> => {
//     return ApiClient.get<ExtraTask[]>('/api/extra-tasks');
//   },
//   
//   getById: async (id: string): Promise<ExtraTask> => {
//     return ApiClient.get<ExtraTask>(`/api/extra-tasks/${id}`);
//   },
// };
// ============================================================================
*/

// Repositorio de recompensas
export const RewardRepository = {
  /**
   * Obtiene todas las recompensas
   */
  getAll: async (): Promise<Reward[]> => {
    return ApiClient.get<Reward[]>('/api/rewards');
  },
  
  /**
   * Obtiene una recompensa por su ID
   */
  getById: async (id: string): Promise<Reward> => {
    return ApiClient.get<Reward>(`/api/rewards/${id}`);
  },
  
  /**
   * Redime una recompensa
   */
  redeem: async (rewardId: string): Promise<ApiResponse<UserStats>> => {
    const response = await ApiClient.post<ApiResponse<UserStats> & { coinsRemaining?: number }, RedeemRewardDTO>(
      `/api/rewards/${rewardId}/redeem`, 
      { rewardId }
    );
    
    // Si la respuesta incluye coinsRemaining, construimos un objeto UserStats
    if (!response.error && response.coinsRemaining !== undefined) {
      const stats = await StatsRepository.getUserStats();
      
      return {
        ...response,
        data: {
          ...stats,
          totalCoins: response.coinsRemaining,
          availableCoins: response.coinsRemaining
        }
      };
    }
    
    return response;
  },
};

// Nuevo: Repositorio de categorías de recompensas
export const RewardCategoryRepository = {
  /**
   * Obtiene todas las categorías de recompensas
   */
  getAll: async (): Promise<RewardCategory[]> => {
    return ApiClient.get<RewardCategory[]>('/api/reward-categories');
  },
  
  /**
   * Obtiene una categoría por su ID
   */
  getById: async (id: string): Promise<RewardCategory> => {
    return ApiClient.get<RewardCategory>(`/api/reward-categories/${id}`);
  },
  
  /**
   * Obtiene todas las recompensas de una categoría
   */
  getRewards: async (categoryId: string): Promise<Reward[]> => {
    return ApiClient.get<Reward[]>(`/api/reward-categories/${categoryId}/rewards`);
  },
};

// Repositorio de estadísticas
export const StatsRepository = {
  /**
   * Obtiene las estadísticas actuales
   */
  get: async (): Promise<UserStats> => {
    return ApiClient.get<UserStats>('/api/stats');
  },
  
  /**
   * Alias para mantener compatibilidad con código existente
   */
  getUserStats: async (): Promise<UserStats> => {
    return StatsRepository.get();
  },
};

// Repositorio de timeline
export const TimelineRepository = {
  /**
   * Obtiene todos los eventos de timeline
   */
  getAll: async (): Promise<TimelineEvent[]> => {
    return ApiClient.get<TimelineEvent[]>('/api/timeline');
  },
  
  /**
   * Obtiene eventos de timeline por fecha
   */
  getByDate: async (date: string): Promise<TimelineEvent[]> => {
    return ApiClient.get<TimelineEvent[]>(`/api/timeline?date=${date}`);
  },
};

// Servicio de salud de la API
export const HealthRepository = {
  /**
   * Verifica si la API está en funcionamiento
   */
  checkHealth: async (): Promise<{ status: string; timestamp: string }> => {
    return ApiClient.get<{ status: string; timestamp: string }>('/api/health');
  },
};

// Repositorio de progreso
export const ProgressRepository = {
  /**
   * Obtiene todo el progreso
   */
  getAll: async (): Promise<ProgressRecord[]> => {
    return ApiClient.get<ProgressRecord[]>('/api/progress');
  },
  
  /**
   * Obtiene el progreso por fecha
   */
  getByDate: async (date: string): Promise<ProgressRecord[]> => {
    return ApiClient.get<ProgressRecord[]>(`/api/progress?date=${date}`);
  },
  
  /**
   * Obtiene el progreso de una tarea específica
   */
  getByTaskId: async (taskId: string): Promise<ProgressRecord[]> => {
    return ApiClient.get<ProgressRecord[]>(`/api/progress/task/${taskId}`);
  },
  
  /**
   * Obtiene el progreso de una tarea en una fecha específica
   */
  getByTaskIdAndDate: async (taskId: string, date: string): Promise<ProgressRecord[]> => {
    return ApiClient.get<ProgressRecord[]>(`/api/progress/task/${taskId}?date=${date}`);
  },
  
  /**
   * Descompletar una tarea
   */
  uncompleteTask: async (taskId: string, date?: string): Promise<ApiResponse<{ taskId: string }>> => {
    const dateParam = date ? `?date=${date}` : '';
    return ApiClient.delete<ApiResponse<{ taskId: string }>>(`/api/progress/${taskId}${dateParam}`);
  }
};

// Exportación unificada de todos los repositorios
export const ApiService = {
  Tasks: TaskRepository,
  // ExtraTasks: ExtraTaskRepository, // DEPRECATED: Ya no existe (2025-01-13)
  Rewards: RewardRepository,
  RewardCategories: RewardCategoryRepository,
  Stats: StatsRepository,
  Timeline: TimelineRepository,
  Progress: ProgressRepository,
  Health: HealthRepository,
};