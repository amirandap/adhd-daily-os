/**
 * Cliente HTTP base (singleton), ApiError y evento global de auth expirada.
 */
import { environment } from '../../config/environment';
import { Logger } from '../../../utils/logger';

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
