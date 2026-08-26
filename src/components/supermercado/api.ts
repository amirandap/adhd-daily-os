/* eslint-disable @typescript-eslint/no-explicit-any */
import { apiFetch as sharedApiFetch, type ApiFetchOptions } from '../../services/apiFetch';

// ─── API helpers ─────────────────────────────────────────────
export const SUPERMERCADO_PATH = '/api/supermercado';

export function apiFetch<T = any>(path: string, options: ApiFetchOptions = {}): Promise<T> {
  return sharedApiFetch<T>(`${SUPERMERCADO_PATH}${path}`, options);
}
