import { environment } from '../../core/config/environment';

// ─── API helpers ─────────────────────────────────────────────
const API_BASE = `${environment.apiUrl}/api/supermercado`;
const apiKey = import.meta.env.VITE_API_KEY || '';

export async function apiFetch(path: string, options: RequestInit = {}) {
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      'X-API-Key': apiKey,
      ...(options.headers || {}),
    },
  });
  if (!res.ok) throw new Error(`API error ${res.status}: ${await res.text()}`);
  return res.json();
}
