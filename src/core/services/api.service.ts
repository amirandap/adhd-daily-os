import { getRewardDisplayIcon } from '../../utils/iconHelpers';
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
  CompleteTaskResponse,
  RedeemRewardDTO,
  TaskPatchDTO,
  ApiResponse,
  RouletteState,
  DifficultyFeedback,
  PriceHistoryEntry,
  PricingConfigDTO,
  RewardPriceHistoryEntry,
  Punishment,
  AuthUser,
  LoginResponse,
  TaskConsistency,
  IncidentReport
} from '../../models';
import { environment } from '../config/environment';
import { Logger } from '../../utils/logger';

/**
 * Evento global disparado cuando el backend responde 401. AuthContext lo
 * escucha para limpiar el token legacy y volver a mostrar el login — sin
 * esto, cada query de React Query reintentaba contra un token vencido
 * indefinidamente en vez de invitar a iniciar sesión de nuevo.
 */
export const AUTH_EXPIRED_EVENT = 'chichi:auth-expired';

/**
 * Un `error` snake_case del backend (`daily_limit_reached`) es un código para
 * el cliente, NO un texto para Chichi. Aplanar la respuesta a un solo string
 * hacía que el código ganara sobre el `message` en español y terminara en
 * pantalla. `ApiError` mantiene ambos separados: `message` siempre legible,
 * `code` para que la UI decida, `details` con los contadores del backend.
 */
const ERROR_CODE_PATTERN = /^[a-z0-9_]+$/;

export class ApiError extends Error {
  readonly code: string | null;
  readonly status: number;
  readonly details: Readonly<Record<string, unknown>>;

  constructor(
    message: string,
    options: { code?: string | null; status: number; details?: Record<string, unknown> }
  ) {
    super(message);
    this.name = 'ApiError';
    this.code = options.code ?? null;
    this.status = options.status;
    this.details = Object.freeze({ ...(options.details ?? {}) });
  }
}

function asString(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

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
    const token = localStorage.getItem('authToken');
    return {
      'Content-Type': 'application/json',
      'X-API-Key': this.apiKey,
      ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
    };
  }
  
  /**
   * Maneja errores de la API de forma centralizada
   */
  private handleError(error: unknown, endpoint: string): never {
    const errorMessage = error instanceof Error ? error.message : 'Error desconocido en la API';
    // A 401 is an expected, already-handled condition: the 401 branch in each
    // verb dispatched AUTH_EXPIRED_EVENT, which clears the stale token and
    // drops the user to the login landing. Logging it as an error just spams
    // the console red on every load with a dead token, so log it quietly.
    if (errorMessage === 'Unauthorized') {
      Logger.debug(`Auth expired [${endpoint}] — redirecting to login`);
    } else {
      Logger.error(`API Error [${endpoint}]:`, error);
    }
    // Re-lanzar el ApiError original: aplanarlo a `new Error(message)` perdía
    // `code`/`details` justo antes de que la UI pudiera usarlos.
    if (error instanceof ApiError) throw error;
    throw new Error(errorMessage);
  }

  /**
   * Construye un ApiError a partir de una respuesta HTTP no exitosa.
   * Soporta JSON, texto plano (ej. "Too many requests..." de express-rate-limit)
   * y respuestas vacías. Garantiza un mensaje útil para el usuario.
   */
  private async extractApiError(response: Response): Promise<ApiError> {
    // Mensajes amigables por código de estado
    const statusFallback = (() => {
      switch (response.status) {
        case 429: return 'Demasiadas solicitudes, espera un momento e inténtalo de nuevo.';
        case 401: return 'No autorizado. Verifica tus credenciales.';
        case 403: return 'Acceso denegado.';
        case 404: return 'Recurso no encontrado.';
        case 500: return 'Error interno del servidor. Inténtalo más tarde.';
        case 502:
        case 503:
        case 504: return 'Servidor no disponible temporalmente. Inténtalo más tarde.';
        default: return `Error ${response.status}: ${response.statusText}`;
      }
    })();

    const plainError = (message: string) => new ApiError(message, { status: response.status });

    try {
      const text = await response.text();
      if (!text) return plainError(statusFallback);
      // Intentar parsear como JSON
      try {
        const data = JSON.parse(text) as Record<string, unknown>;
        const rawError = asString(data?.error);
        const rawMessage = asString(data?.message);
        const isCode = !!rawError && ERROR_CODE_PATTERN.test(rawError);
        const { error: _error, message: _message, code: _code, ...details } = data ?? {};
        return new ApiError(
          rawMessage || (isCode ? statusFallback : rawError) || statusFallback,
          {
            code: asString(data?.code) ?? (isCode ? rawError : null),
            status: response.status,
            details,
          }
        );
      } catch {
        // No es JSON: usar texto plano si es razonablemente corto
        const trimmed = text.trim();
        if (trimmed.length > 0 && trimmed.length < 200) return plainError(trimmed);
        return plainError(statusFallback);
      }
    } catch (err) {
      Logger.warn('Failed to read error response body', err);
      return plainError(statusFallback);
    }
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
        if (response.status === 401) {
          window.dispatchEvent(new Event(AUTH_EXPIRED_EVENT));
        }
        throw await this.extractApiError(response);
      }

      return await response.json() as T;
    } catch (error) {
      return this.handleError(error, endpoint);
    }
  }

  /**
   * Método genérico para peticiones POST
   */
  public async post<T, R = unknown>(endpoint: string, data: R, extraHeaders?: Record<string, string>): Promise<T> {
    try {
      const response = await fetch(`${this.baseUrl}${endpoint}`, {
        method: 'POST',
        headers: { ...this.getHeaders(), ...extraHeaders },
        body: JSON.stringify(data),
      });

      if (!response.ok) {
        if (response.status === 401) {
          window.dispatchEvent(new Event(AUTH_EXPIRED_EVENT));
        }
        throw await this.extractApiError(response);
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
        if (response.status === 401) {
          window.dispatchEvent(new Event(AUTH_EXPIRED_EVENT));
        }
        throw await this.extractApiError(response);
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
        if (response.status === 401) {
          window.dispatchEvent(new Event(AUTH_EXPIRED_EVENT));
        }
        throw await this.extractApiError(response);
      }

      // Un DELETE exitoso responde 204 sin body; parsearlo tiraría error.
      if (response.status === 204) {
        return undefined as T;
      }
      const text = await response.text();
      return (text ? JSON.parse(text) : undefined) as T;
    } catch (error) {
      return this.handleError(error, endpoint);
    }
  }

  /**
   * POST de multipart/form-data (uploads). No fija Content-Type — el navegador
   * pone el boundary correcto de multipart automáticamente. Mantiene X-API-Key
   * y Authorization como el resto de peticiones.
   */
  public async postForm<T>(endpoint: string, formData: FormData): Promise<T> {
    try {
      const token = localStorage.getItem('authToken');
      const response = await fetch(`${this.baseUrl}${endpoint}`, {
        method: 'POST',
        headers: {
          'X-API-Key': this.apiKey,
          ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
        },
        body: formData,
      });

      if (!response.ok) {
        if (response.status === 401) {
          window.dispatchEvent(new Event(AUTH_EXPIRED_EVENT));
        }
        // `extractApiError` (main) reemplazó a `extractErrorMessage` (branch):
        // devuelve un ApiError con code/details en vez de aplanar todo a string.
        throw await this.extractApiError(response);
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
        if (response.status === 401) {
          window.dispatchEvent(new Event(AUTH_EXPIRED_EVENT));
        }
        throw await this.extractApiError(response);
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
   * Constancia de cada tarea en la ventana móvil de 7 días.
   * Alimenta la tira de días y la lista de tareas en caída del panel de papá.
   */
  getConsistency: async (): Promise<TaskConsistency[]> => {
    return ApiClient.get<TaskConsistency[]>('/api/tasks/consistency');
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
   * Actualiza parcialmente una tarea (solo los campos enviados)
   */
  patch: async (id: string, updates: TaskPatchDTO): Promise<{ message: string }> => {
    return ApiClient.patch<{ message: string }, TaskPatchDTO>(`/api/tasks/${id}`, updates);
  },

  /**
   * Elimina una tarea
   */
  delete: async (id: string): Promise<void> => {
    return ApiClient.delete<void>(`/api/tasks/${id}`);
  },

  /**
   * Historial de precios dinámicos (todos los cambios recientes)
   */
  getPriceHistory: async (limit: number = 50): Promise<PriceHistoryEntry[]> => {
    return ApiClient.get<PriceHistoryEntry[]>(`/api/tasks/price-history?limit=${limit}`);
  },

  /**
   * Historial de precios para una tarea específica
   */
  getPriceHistoryForTask: async (taskId: string, limit: number = 30): Promise<PriceHistoryEntry[]> => {
    return ApiClient.get<PriceHistoryEntry[]>(`/api/tasks/${taskId}/price-history?limit=${limit}`);
  },

  /**
   * Configuración del algoritmo de precios dinámicos (fine-tuning)
   */
  getPricingConfig: async (): Promise<PricingConfigDTO> => {
    return ApiClient.get<PricingConfigDTO>('/api/tasks/pricing-config');
  },
  updatePricingConfig: async (updates: Partial<PricingConfigDTO>): Promise<{ message: string }> => {
    return ApiClient.patch<{ message: string }, Partial<PricingConfigDTO>>('/api/tasks/pricing-config', updates);
  },
  /**
   * Toggle de hora máxima (endTime) para completar tareas. Apagado por defecto.
   */
  getDeadlineEnforcement: async (): Promise<{ enforceTaskDeadline: boolean }> => {
    return ApiClient.get<{ enforceTaskDeadline: boolean }>('/api/tasks/deadline-enforcement');
  },
  setDeadlineEnforcement: async (enforceTaskDeadline: boolean): Promise<{ enforceTaskDeadline: boolean }> => {
    return ApiClient.put<{ enforceTaskDeadline: boolean }, { enforceTaskDeadline: boolean }>(
      '/api/tasks/deadline-enforcement',
      { enforceTaskDeadline }
    );
  },
  /**
   * Dispara el algoritmo manualmente (botón "ejecutar ahora")
   */
  runPricingNow: async (): Promise<{ message: string }> => {
    return ApiClient.post<{ message: string }, Record<string, never>>('/api/tasks/pricing/run-now', {});
  },
  
  /**
   * Completa una tarea
   */
  complete: async (
    taskId: string,
    taskName: string,
    coins: number,
    difficultyFeedback?: 'angry' | 'neutral' | 'happy'
  ): Promise<CompleteTaskResponse> => {
    const response = await ApiClient.post<
      ApiResponse<ProgressRecord> & {
        consistencyBonus?: number;
        consistencyLabel?: string | null;
        consistencyRatio?: number;
      },
      CompleteTaskDTO
    >('/api/progress/complete', {
      taskId,
      taskName,
      coins,
      difficultyFeedback
    });

    // Build the ProgressRecord from request params.
    // Stats are NOT embedded here — React Query's onSettled invalidation
    // handles the userStats refetch automatically.
    return {
      ...response,
      // El backend decide el bonus por constancia; el cliente sólo lo muestra.
      consistencyBonus: response.consistencyBonus ?? 0,
      consistencyLabel: response.consistencyLabel ?? null,
      data: {
        taskId,
        completed: true,
        completedAt: new Date().toISOString(),
        coinsEarned: coins,
        difficultyFeedback,
      }
    };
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
export interface PrerequisiteConfigRow {
  taskId: string;
  taskName: string;
  daysOfWeek: string;
  enabled: number | boolean;
  sortOrder: number;
}

export const RewardRepository = {
  getPrerequisitesConfig: async (rewardId: string): Promise<PrerequisiteConfigRow[]> => {
    return ApiClient.get<PrerequisiteConfigRow[]>(`/api/rewards/${encodeURIComponent(rewardId)}/prerequisites/config`);
  },
  savePrerequisite: async (rewardId: string, params: {
    taskId: string;
    daysOfWeek: string;
    enabled: boolean;
  }): Promise<{ok: boolean}> => {
    return ApiClient.put<{ok: boolean}, typeof params>(
      `/api/rewards/${encodeURIComponent(rewardId)}/prerequisites`, params
    );
  },
  deletePrerequisite: async (rewardId: string, taskId: string): Promise<{ok: boolean}> => {
    return ApiClient.delete<{ok: boolean}>(
      `/api/rewards/${encodeURIComponent(rewardId)}/prerequisites/${encodeURIComponent(taskId)}`
    );
  },
  /**
   * Obtiene todas las recompensas
   */
  getAll: async (): Promise<Reward[]> => {
    const rewards = await ApiClient.get<Reward[]>('/api/rewards');
    return rewards.map(reward => ({ ...reward, emoji: getRewardDisplayIcon(reward) }));
  },
  
  /**
   * Obtiene una recompensa por su ID
   */
  getById: async (id: string): Promise<Reward> => {
    const reward = await ApiClient.get<Reward>(`/api/rewards/${id}`);
    return { ...reward, emoji: getRewardDisplayIcon(reward) };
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
  delete: async (id: string): Promise<void> => {
    return ApiClient.delete<void>(`/api/rewards/${id}`);
  },
  
  /**
   * Redime una recompensa
   * Stats se actualizan vía React Query invalidation en onSettled, no aquí.
   */
  redeem: async (rewardId: string): Promise<ApiResponse<{ totalCoins: number; tasksCompleted: number; currentStreak: number }>> => {
    // Desde /horario el servidor aplica las ventanas de tienda del horario lineal.
    const fromRoutineView = window.location.pathname.startsWith('/horario');
    return ApiClient.post<ApiResponse<{ totalCoins: number; tasksCompleted: number; currentStreak: number }>, RedeemRewardDTO>(
      `/api/rewards/${rewardId}/redeem`,
      { rewardId },
      fromRoutineView ? { 'X-Routine-Mode': '1' } : undefined
    );
  },

  /**
   * Devuelve un canje accidental (solo padres). Borra la fila de activity_log
   * correspondiente — refunda las monedas y, si aplica, revierte el spike de
   * precio dinámico que ese canje haya disparado.
   */
  unclaim: async (activityLogId: number): Promise<ApiResponse<{ rewardName: string; coinsRefunded: number; priceReverted: boolean }>> => {
    return ApiClient.post<ApiResponse<{ rewardName: string; coinsRefunded: number; priceReverted: boolean }>, Record<string, never>>(
      `/api/rewards/redemptions/${activityLogId}/unclaim`,
      {}
    );
  },

  /**
   * Historial de precios dinámicos de rewards (todos los cambios recientes)
   */
  getPriceHistory: async (limit: number = 50): Promise<RewardPriceHistoryEntry[]> => {
    return ApiClient.get<RewardPriceHistoryEntry[]>(`/api/rewards/price-history?limit=${limit}`);
  },
  /**
   * Historial de precios para un reward específico
   */
  getPriceHistoryForReward: async (rewardId: string, limit: number = 30): Promise<RewardPriceHistoryEntry[]> => {
    return ApiClient.get<RewardPriceHistoryEntry[]>(`/api/rewards/${rewardId}/price-history?limit=${limit}`);
  },
};

// Nuevo: Repositorio de categorías de recompensas
// El router /api/reward-categories fue eliminado: solo aplanaba
// metadata ⇄ {startHour, endHour} sobre /api/categories?type=time_slot.
// Ese mapeo vive ahora acá, del lado del cliente.
interface TimeSlotCategoryDTO {
  id: string;
  name: string;
  emoji: string;
  orderIndex?: number;
  metadata?: { startHour?: string | null; endHour?: string | null } | null;
}

const toRewardCategory = (cat: TimeSlotCategoryDTO): RewardCategory => ({
  id: cat.id,
  name: cat.name,
  emoji: cat.emoji,
  orderIndex: cat.orderIndex,
  startHour: cat.metadata?.startHour ?? null,
  endHour: cat.metadata?.endHour ?? null,
});

export const RewardCategoryRepository = {
  /**
   * Obtiene todas las categorías de recompensas
   */
  getAll: async (): Promise<RewardCategory[]> => {
    const categories = await ApiClient.get<TimeSlotCategoryDTO[]>('/api/categories?type=time_slot&applicable_to=rewards');
    return categories.map(toRewardCategory);
  },

  /**
   * Crea una nueva categoría de recompensa
   */
  create: async (category: Partial<RewardCategory>): Promise<RewardCategory> => {
    const created = await ApiClient.post<TimeSlotCategoryDTO, Record<string, unknown>>('/api/categories', {
      id: category.id,
      name: category.name,
      emoji: category.emoji,
      type: 'time_slot',
      applicableTo: 'rewards',
      orderIndex: category.orderIndex ?? 0,
      metadata: {
        startHour: category.startHour ?? null,
        endHour: category.endHour ?? null,
      },
    });
    return toRewardCategory(created);
  },
};

/** Categorías de incentivo: las mismas time_slot pero aplicables a tareas (no a premios). */
export const IncentiveCategoryRepository = {
  getAll: async (): Promise<RewardCategory[]> => {
    const categories = await ApiClient.get<TimeSlotCategoryDTO[]>('/api/categories?type=time_slot&applicable_to=tasks');
    return categories.map(toRewardCategory);
  },

  create: async (category: Partial<RewardCategory>): Promise<RewardCategory> => {
    const created = await ApiClient.post<TimeSlotCategoryDTO, Record<string, unknown>>('/api/categories', {
      id: category.id,
      name: category.name,
      emoji: category.emoji,
      type: 'time_slot',
      applicableTo: 'tasks',
      orderIndex: category.orderIndex ?? 0,
    });
    return toRewardCategory(created);
  },

  delete: async (id: string): Promise<void> => {
    return ApiClient.delete<void>(`/api/categories/${id}`);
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
    return ApiClient.patch<Category, Partial<Category>>(`/api/categories/${id}`, updates);
  },
  
  /**
   * Elimina una categoría
   */
  delete: async (id: string): Promise<void> => {
    return ApiClient.delete<void>(`/api/categories/${id}`);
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

export const PunishmentRepository = {
  getAll: async (): Promise<Punishment[]> => {
    return ApiClient.get<Punishment[]>('/api/punishments');
  },
  create: async (punishment: Partial<Punishment>): Promise<{ message: string }> => {
    return ApiClient.post<{ message: string }, Partial<Punishment>>('/api/punishments', punishment);
  },
  update: async (id: string, updates: Partial<Punishment>): Promise<{ message: string }> => {
    return ApiClient.put<{ message: string }, Partial<Punishment>>(`/api/punishments/${id}`, updates);
  },
  delete: async (id: string): Promise<void> => {
    return ApiClient.delete<void>(`/api/punishments/${id}`);
  },
  apply: async (id: string): Promise<{ coinsSpent: number; coinsRemaining: number }> => {
    return ApiClient.post(`/api/punishments/${id}/apply`, {});
  },
};

interface RawAuthUser {
  id: number;
  name: string;
  role: 'child' | 'parent';
  avatar_emoji: string;
  avatar_url: string | null;
  child_id: number | null;
}

export const AuthRepository = {
  // GET /api/child-auth/users responds with the raw DB row shape
  // (avatar_emoji, child_id) — map it to AuthUser's camelCase here so every
  // caller gets the same shape login() already returns.
  getUsers: async (familySlug?: string): Promise<AuthUser[]> => {
    const qs = familySlug ? `?familySlug=${encodeURIComponent(familySlug)}` : '';
    const rows = await ApiClient.get<RawAuthUser[]>(`/api/child-auth/users${qs}`);
    return rows.map(row => ({
      id: row.id,
      name: row.name,
      role: row.role,
      avatarEmoji: row.avatar_emoji,
      avatarUrl: row.avatar_url,
      childId: row.child_id,
    }));
  },
  login: async (userId: number, pin: string): Promise<LoginResponse> => {
    return ApiClient.post<LoginResponse, { userId: number; pin: string }>('/api/child-auth/login', { userId, pin });
  },
};

// Parent-only management of child PIN access (gestión desde el panel de papá).
// All endpoints require a better-auth parent session (cookie, same-origin).
export interface ManagedChild {
  id: number;
  name: string;
  avatarEmoji: string;
  avatarUrl: string | null;
  childId: number | null;
  active: boolean;
  hasPin: boolean;
}

export interface ChildSession {
  id: string;
  userId: number;
  childName: string;
  avatarEmoji: string;
  ipAddress: string | null;
  userAgent: string | null;
  createdAt: string;
  lastSeenAt: string;
}

export const AuthManageRepository = {
  getChildren: async (): Promise<ManagedChild[]> => {
    return ApiClient.get<ManagedChild[]>('/api/child-auth/manage/children');
  },
  changePin: async (userId: number, pin: string): Promise<{ message: string; revokedSessions: number }> => {
    return ApiClient.put<{ message: string; revokedSessions: number }, { pin: string }>(
      `/api/child-auth/manage/children/${userId}/pin`,
      { pin }
    );
  },
  getSessions: async (): Promise<ChildSession[]> => {
    return ApiClient.get<ChildSession[]>('/api/child-auth/manage/sessions');
  },
  revokeSession: async (id: string): Promise<{ message: string }> => {
    return ApiClient.delete<{ message: string }>(`/api/child-auth/manage/sessions/${id}`);
  },
  revokeAllSessions: async (): Promise<{ message: string; revokedSessions: number }> => {
    return ApiClient.delete<{ message: string; revokedSessions: number }>('/api/child-auth/manage/sessions');
  },
};

// ─── Profile switcher (Netflix-style) ──────────────────────────────────────
// Parent-only. Every endpoint requires a better-auth parent session (cookie),
// enforced server-side by requireParentOrg.

export interface ProfileChild {
  id: number;
  name: string;
  avatarEmoji: string;
  avatarUrl: string | null;
}

export interface ProfileParent {
  id: string;
  name: string;
  email: string;
  image: string | null;
}

export interface ProfilesResponse {
  children: ProfileChild[];
  parents: ProfileParent[];
}

export const ProfileRepository = {
  /** List active children + parent members of the current org for the switcher. */
  getProfiles: async (): Promise<ProfilesResponse> => {
    return ApiClient.get<ProfilesResponse>('/api/profiles');
  },
  /** Mint a child session for the parent WITHOUT a PIN prompt. */
  switchToChild: async (userId: number): Promise<LoginResponse> => {
    return ApiClient.post<LoginResponse, Record<string, never>>(
      `/api/profiles/switch/child/${userId}`,
      {}
    );
  },
  /** Upload/replace a child's photo (parent managing the child). */
  uploadChildAvatar: async (userId: number, file: File): Promise<{ avatarUrl: string }> => {
    const form = new FormData();
    form.append('avatar', file);
    return ApiClient.postForm<{ avatarUrl: string }>(`/api/profiles/child/${userId}/avatar`, form);
  },
  /** Upload/replace the current parent's own photo (better-auth user.image). */
  uploadMyAvatar: async (file: File): Promise<{ image: string }> => {
    const form = new FormData();
    form.append('avatar', file);
    return ApiClient.postForm<{ image: string }>('/api/profiles/me/avatar', form);
  },
};

// Registro de incidentes — behavioral incident log (child-scoped)
export const IncidentRepository = {
  getAll: async (): Promise<Array<IncidentReport & { id: string }>> => {
    return ApiClient.get<Array<IncidentReport & { id: string }>>('/api/incidentes');
  },
  create: async (report: IncidentReport): Promise<{ id: string; message: string }> => {
    return ApiClient.post<{ id: string; message: string }, IncidentReport>('/api/incidentes', report);
  },
};

// Repositorio de la ruleta diaria
export const RouletteRepository = {
  /**
   * Devuelve el estado de la ruleta para hoy (o null si no hay entrada aún)
   */
  getToday: async (): Promise<RouletteState | null> => {
    try {
      return await ApiClient.get<RouletteState | null>('/api/roulette/today');
    } catch (error) {
      // "Todavía no giró hoy" es un 404, no un fallo: se traduce a null para
      // que la UI distinga ausencia de error real.
      if (error instanceof ApiError && error.status === 404) return null;
      throw error;
    }
  },

  /**
   * Gira la ruleta. Idempotente: si ya hay entrada para hoy, devuelve la misma.
   */
  spin: async (): Promise<RouletteState> => {
    return ApiClient.post<RouletteState, Record<string, never>>('/api/roulette/spin', {});
  },

  /**
   * Completa la tarea elegida por la ruleta aplicando el multiplicador (3×).
   */
  complete: async (
    taskId: string,
    taskName: string,
    coins: number,
    difficultyFeedback?: DifficultyFeedback
  ): Promise<ApiResponse<{ coins: number; multiplier: number; coinsRemaining?: number }>> => {
    return ApiClient.post<
      ApiResponse<{ coins: number; multiplier: number; coinsRemaining?: number }>,
      CompleteTaskDTO
    >('/api/roulette/complete', { taskId, taskName, coins, difficultyFeedback });
  },
};

// Exportación unificada de todos los repositorios
export const ApiService = {
  Tasks: TaskRepository,
  // ExtraTasks: ExtraTaskRepository, // DEPRECATED: Ya no existe (2025-01-13)
  Rewards: RewardRepository,
  RewardCategories: RewardCategoryRepository,
  IncentiveCategories: IncentiveCategoryRepository,
  Categories: CategoryRepository,
  Stats: StatsRepository,
  Timeline: TimelineRepository,
  Progress: ProgressRepository,
  Health: HealthRepository,
  Roulette: RouletteRepository,
  Punishments: PunishmentRepository,
  Auth: AuthRepository,
};