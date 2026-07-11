import { environment } from '../../core/config/environment';

// ─── API ─────────────────────────────────────────────────────────────────────

export const API_BASE = `${environment.apiUrl}/api/supermercado/invoices`;
export const apiKey = import.meta.env.VITE_API_KEY || '';

export async function apiFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      'X-API-Key': apiKey,
      ...(options.headers || {}),
    },
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(body || `HTTP ${res.status}`);
  }
  return res.json() as Promise<T>;
}
