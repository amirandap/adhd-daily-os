/**
 * Cliente HTTP de los repositorios: envoltorio fino sobre `services/apiFetch`
 * (único parser de errores y único manejador de 401). Re-exporta `ApiError` y
 * `AUTH_EXPIRED_EVENT` para los imports existentes.
 */
import { apiFetch } from '../../../services/apiFetch';

export { ApiError, AUTH_EXPIRED_EVENT } from '../../../services/apiFetch';

const json = (method: string, data: unknown, headers?: Record<string, string>): RequestInit => ({
  method,
  body: JSON.stringify(data),
  ...(headers ? { headers } : {}),
});

export const ApiClient = {
  get: <T>(endpoint: string): Promise<T> => apiFetch<T>(endpoint),
  post: <T, R = unknown>(endpoint: string, data: R, extraHeaders?: Record<string, string>): Promise<T> =>
    apiFetch<T>(endpoint, json('POST', data, extraHeaders)),
  put: <T, R = unknown>(endpoint: string, data: R): Promise<T> => apiFetch<T>(endpoint, json('PUT', data)),
  patch: <T, R = unknown>(endpoint: string, data: R): Promise<T> => apiFetch<T>(endpoint, json('PATCH', data)),
  delete: <T>(endpoint: string): Promise<T> => apiFetch<T>(endpoint, { method: 'DELETE' }),
  /** multipart/form-data: el navegador pone el boundary (apiFetch no fija Content-Type). */
  postForm: <T>(endpoint: string, formData: FormData): Promise<T> =>
    apiFetch<T>(endpoint, { method: 'POST', body: formData }),
};
