import { API_BASE_URL, API_KEY, apiFetch as sharedApiFetch, apiFetchBlob, type ApiFetchOptions } from '../../services/apiFetch';

// ─── API ─────────────────────────────────────────────────────────────────────

export const INVOICES_PATH = '/api/supermercado/invoices';
export const API_BASE = `${API_BASE_URL}${INVOICES_PATH}`;
export const apiKey = API_KEY;

export function apiFetch<T = unknown>(path: string, options: ApiFetchOptions = {}): Promise<T> {
  return sharedApiFetch<T>(`${INVOICES_PATH}${path}`, options);
}

export function apiFetchInvoiceBlob(path: string, options: ApiFetchOptions = {}): Promise<Blob> {
  return apiFetchBlob(`${INVOICES_PATH}${path}`, options);
}
