import { environment } from '../core/config/environment';
import { ApiError, AUTH_EXPIRED_EVENT } from '../core/services/api.service';
import { Logger } from '../utils/logger';

export const API_BASE_URL = environment.apiUrl;
export const API_KEY = environment.apiKey;

const ERROR_CODE_PATTERN = /^[a-z0-9_]+$/;
const RETRYABLE_STATUS = new Set([408, 429, 500, 502, 503, 504]);
const DEFAULT_RETRY_DELAY_MS = 500;

export interface ApiFetchOptions extends RequestInit {
  retries?: number;
  retryDelayMs?: number;
}

function asString(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

function isRawBody(body: BodyInit | null | undefined): boolean {
  return (
    body instanceof FormData ||
    body instanceof Blob ||
    body instanceof URLSearchParams ||
    body instanceof ArrayBuffer
  );
}

export function resolveApiUrl(path: string): string {
  if (/^https?:\/\//.test(path)) return path;
  return `${API_BASE_URL}${path}`;
}

export function buildApiHeaders(init: RequestInit = {}): Headers {
  const headers = new Headers(init.headers);
  if (!headers.has('X-API-Key')) headers.set('X-API-Key', API_KEY);

  const token = localStorage.getItem('authToken');
  if (token && !headers.has('Authorization')) headers.set('Authorization', `Bearer ${token}`);

  if (!headers.has('Content-Type') && !isRawBody(init.body)) {
    headers.set('Content-Type', 'application/json');
  }
  return headers;
}

/**
 * Convierte una respuesta HTTP fallida en un `ApiError` (clase definida en
 * `core/services/api.service.ts`, no se duplica aquí).
 */
export async function parseApiError(response: Response): Promise<ApiError> {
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
      const trimmed = text.trim();
      if (trimmed.length > 0 && trimmed.length < 200) return plainError(trimmed);
      return plainError(statusFallback);
    }
  } catch (err) {
    Logger.warn('Failed to read error response body', err);
    return plainError(statusFallback);
  }
}

function isIdempotent(method: string | undefined): boolean {
  const verb = (method ?? 'GET').toUpperCase();
  return verb === 'GET' || verb === 'HEAD';
}

function isAbort(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError';
}

const delay = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

/**
 * Petición autenticada que devuelve la `Response` cruda. Dispara
 * `AUTH_EXPIRED_EVENT` ante un 401 y lanza `ApiError` en cualquier respuesta
 * no exitosa.
 */
export async function apiRequest(path: string, options: ApiFetchOptions = {}): Promise<Response> {
  const { retries = 0, retryDelayMs = DEFAULT_RETRY_DELAY_MS, ...init } = options;
  const url = resolveApiUrl(path);
  const canRetry = isIdempotent(init.method);
  const attempts = canRetry ? retries + 1 : 1;

  let lastError: unknown;
  for (let attempt = 0; attempt < attempts; attempt++) {
    if (attempt > 0) await delay(retryDelayMs * attempt);
    try {
      const response = await fetch(url, { ...init, headers: buildApiHeaders(init) });
      if (response.ok) return response;

      if (response.status === 401) window.dispatchEvent(new Event(AUTH_EXPIRED_EVENT));

      const error = await parseApiError(response);
      if (attempt < attempts - 1 && RETRYABLE_STATUS.has(response.status)) {
        lastError = error;
        continue;
      }
      throw error;
    } catch (err) {
      if (isAbort(err) || err instanceof ApiError) throw err;
      lastError = err;
      if (attempt === attempts - 1) {
        throw new ApiError(err instanceof Error ? err.message : 'Error de red', { status: 0 });
      }
    }
  }

  throw lastError instanceof Error ? lastError : new ApiError('Error de red', { status: 0 });
}

/**
 * Petición autenticada con parseo JSON. Devuelve `undefined` en respuestas sin
 * cuerpo (204 / body vacío) en vez de reventar en `res.json()`.
 */
export async function apiFetch<T = unknown>(path: string, options: ApiFetchOptions = {}): Promise<T> {
  const response = await apiRequest(path, options);
  if (response.status === 204) return undefined as T;
  const text = await response.text();
  if (!text) return undefined as T;
  return JSON.parse(text) as T;
}

export async function apiFetchBlob(path: string, options: ApiFetchOptions = {}): Promise<Blob> {
  const response = await apiRequest(path, options);
  return response.blob();
}
