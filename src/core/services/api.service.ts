/**
 * API Service
 * Servicio centralizado para todas las interacciones con la API backend.
 * Implementa patrón de diseño Singleton para asegurar una única instancia.
 */
import type { 
  Task, 
  Reward,
  RewardCategory,
  Category,
  ProgressRecord, 
  UserStats, 
  TimelineEvent,
  CompleteTaskDTO,
  RedeemRewardDTO,
  ApiResponse 
} from '../../models';
import { environment } from '../config/environment';
import { Logger } from '../../utils/logger';

class ApiServiceClass {
  private readonly baseUrl: string = environment.apiUrl;
  private readonly apiKey: string = import.meta.env.VITE_API_KEY || '';
  private static instance: ApiServiceClass;
  
  private constructor() {
    // Constructor privado para asegurar patrón Singleton
    if (!this.apiKey) {
      Logger.warn('⚠️ VITE_API_KEY not configured. API calls will fail.');
    }
  }
  
  public static getInstance(): ApiServiceClass {
    if (!ApiServiceClass.instance) {
      ApiServiceClass.instance = new ApiServiceClass();
    }
    return ApiServiceClass.instance;
  }

  /**
   * Obtiene los headers con autenticación
   */
  private getHeaders(): HeadersInit {
    return {
      'Content-Type': 'application/json',
      'X-API-Key': this.apiKey
    };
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
      const response = await fetch(`${this.baseUrl}${endpoint}`, {
        headers: this.getHeaders()
      });
      
      if (!response.ok) {
        const errorData = await response.json().catch((err) => {
          Logger.warn('Failed to parse error response', err);
          return { error: 'Unknown error occurred' };
        });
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
        headers: this.getHeaders(),
        body: JSON.stringify(data),
      });
      
      if (!response.ok) {
        const errorData = await response.json().catch((err) => {
        Logger.warn('Failed to parse error response', err);
        return { error: 'Unknown error occurred' };
      });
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
        headers: this.getHeaders(),
        body: JSON.stringify(data),
      });
      
      if (!response.ok) {
        const errorData = await response.json().catch((err) => {
        Logger.warn('Failed to parse error response', err);
        return { error: 'Unknown error occurred' };
      });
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
        headers: this.getHeaders()
      });
      
      if (!response.ok) {
        const errorData = await response.json().catch((err) => {
        Logger.warn('Failed to parse error response', err);
        return { error: 'Unknown error occurred' };
      });
        throw new Error(errorData.error || `Error ${response.status}: ${response.statusText}`);
      }
      
      return await response.json() as T;
    } catch (error) {
      return this.handleError(error, endpoint);
    }
  }

  /**
   * Método genérico para peticiones PATCH
   */
  public async patch<T, R = unknown>(endpoint: string, data: R): Promise<T> {
    try {
      const response = await fetch(`${this.baseUrl}${endpoint}`, {
        method: 'PATCH',
        headers: this.getHeaders(),
        body: JSON.stringify(data),
      });
      
      if (!response.ok) {
        const errorData = await response.json().catch((err) => {
        Logger.warn('Failed to parse error response', err);
        return { error: 'Unknown error occurred' };
      });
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
   * Crea una nueva tarea
   */
  create: async (task: Partial<Task>): Promise<Task> => {
    return ApiClient.post<Task, Partial<Task>>('/api/tasks', task);
  },
  
  /**
   * Actualiza una tarea existente
   */
  update: async (id: string, updates: Partial<Task>): Promise<Task> => {
    return ApiClient.put<Task, Partial<Task>>(`/api/tasks/${id}`, updates);
  },
  
  /**
   * Elimina una tarea
   */
  delete: async (id: string): Promise<{ success: boolean; message: string }> => {
    return ApiClient.delete<{ success: boolean; message: string }>(`/api/tasks/${id}`);
  },
  
  /**
   * Completa una tarea
   */
  complete: async (
    taskId: string,
    taskName: string,
    coins: number,
    difficultyFeedback?: 'angry' | 'neutral' | 'happy'
  ): Promise<ApiResponse<ProgressRecord>> => {
    const response = await ApiClient.post<ApiResponse<ProgressRecord>, CompleteTaskDTO>('/api/progress/complete', {
      taskId,
      taskName,
      coins,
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
          coinsEarned: coins,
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

  /**
   * Reordena las tareas actualizando su displayOrder
   */
  reorder: async (tasks: { id: string; displayOrder: number }[]): Promise<{ message: string }> => {
    return ApiClient.patch<{ message: string }, { tasks: { id: string; displayOrder: number }[] }>(
      '/api/tasks/reorder',
      { tasks }
    );
  },

  };

export const ApiRepository = {
};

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
   * Crea una nueva recompensa
   */
  create: async (reward: Partial<Reward>): Promise<Reward> => {
    return ApiClient.post<Reward, Partial<Reward>>('/api/rewards', reward);
  },
  
  /**
   * Actualiza una recompensa existente
   */
  update: async (id: string, updates: Partial<Reward>): Promise<Reward> => {
    return ApiClient.put<Reward, Partial<Reward>>(`/api/rewards/${id}`, updates);
  },
  
  /**
   * Elimina una recompensa
   */
  delete: async (id: string): Promise<{ success: boolean; message: string }> => {
    return ApiClient.delete<{ success: boolean; message: string }>(`/api/rewards/${id}`);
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
   * Crea una nueva categoría de recompensa
   */
  create: async (category: Partial<RewardCategory>): Promise<RewardCategory> => {
    return ApiClient.post<RewardCategory, Partial<RewardCategory>>('/api/reward-categories', category);
  },
};

// Repositorio de categorías unificadas
export const CategoryRepository = {
  /**
   * Obtiene todas las categorías
   */
  getAll: async (): Promise<Category[]> => {
    return ApiClient.get<Category[]>('/api/categories');
  },
  
  /**
   * Obtiene categorías por tipo
   */
  getByType: async (type: 'skill' | 'task_type' | 'reward_type' | 'time_slot'): Promise<Category[]> => {
    return ApiClient.get<Category[]>(`/api/categories/type/${type}`);
  },
  
  /**
   * Obtiene una categoría por ID
   */
  getById: async (id: string): Promise<Category> => {
    return ApiClient.get<Category>(`/api/categories/${id}`);
  },
  
  /**
   * Crea una nueva categoría
   */
  create: async (category: Partial<Category>): Promise<Category> => {
    return ApiClient.post<Category, Partial<Category>>('/api/categories', category);
  },
  
  /**
   * Actualiza una categoría existente
   */
  update: async (id: string, updates: Partial<Category>): Promise<Category> => {
    return ApiClient.put<Category, Partial<Category>>(`/api/categories/${id}`, updates);
  },
  
  /**
   * Elimina una categoría
   */
  delete: async (id: string): Promise<{ success: boolean; message: string }> => {
    return ApiClient.delete<{ success: boolean; message: string }>(`/api/categories/${id}`);
  },
  
  // Helper methods
  getSkills: async (): Promise<Category[]> => {
    return CategoryRepository.getByType('skill');
  },
  
  getTaskTypes: async (): Promise<Category[]> => {
    return CategoryRepository.getByType('task_type');
  },
  
  getRewardTypes: async (): Promise<Category[]> => {
    return CategoryRepository.getByType('reward_type');
  },
  
  getTimeSlots: async (): Promise<Category[]> => {
    return CategoryRepository.getByType('time_slot');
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
   * Descompletar una tarea
   */
  uncompleteTask: async (taskId: string, taskName: string, coins: number): Promise<ApiResponse<{ message: string; coins: number }>> => {
    return ApiClient.post<ApiResponse<{ message: string; coins: number }>>('/api/progress/uncomplete', {
      taskId,
      taskName,
      coins
    });
  }
};

// Exportación unificada de todos los repositorios
export const ApiService = {
  Tasks: TaskRepository,
  // ExtraTasks: ExtraTaskRepository, // DEPRECATED: Ya no existe (2025-01-13)
  Rewards: RewardRepository,
  RewardCategories: RewardCategoryRepository,
  Categories: CategoryRepository,
  Stats: StatsRepository,
  Timeline: TimelineRepository,
  Progress: ProgressRepository,
  Health: HealthRepository,
};