/**
 * Home Assistant Browser Service
 *
 * Ejecuta acciones de Home Assistant directamente desde el navegador.
 * El navegador siempre puede alcanzar homeassistant.local (red local),
 * mientras que el servidor de producción (Digital Ocean) no puede.
 *
 * La configuración se guarda en localStorage bajo 'ha_browser_config'.
 */
import { Logger } from '../utils/logger';
import { apiFetch } from './apiFetch';

export const HA_ENV_URLS_PATH = '/api/monitoring/homeassistant/env-urls';

export interface HABrowserConfig {
  enabled: boolean;
  url: string;   // ej: "http://homeassistant.local:8123"
  token: string; // Long-lived access token
}

export interface HAAction {
  type: 'increment_sensor' | 'call_service' | 'toggle_entity' | 'composite' | 'disable_automation_temporarily';
  entity_id: string;
  value?: number;
  service?: string;
  data?: Record<string, unknown>;
  actions?: HAAction[];
}

const STORAGE_KEY = 'ha_browser_config';

/**
 * Timeout de la llamada bloqueante a un script: Home Assistant no responde
 * hasta que el script termina, y los scripts de premios tienen delays (~10 s).
 */
export const HA_BROWSER_SCRIPT_TIMEOUT_MS = 30000;

const SCRIPT_TURN_ON_SERVICE = 'script.turn_on';
const SCRIPT_ENTITY_PATTERN = /^script\.([a-z0-9_]+)$/;

// ─── Config helpers ────────────────────────────────────────────────────────

export function getHAConfig(): HABrowserConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { enabled: false, url: 'http://homeassistant.local:8123', token: '' };
    return JSON.parse(raw) as HABrowserConfig;
  } catch (err) {
    Logger.warn('[HA Browser] Config en localStorage ilegible, usando valores por defecto', err);
    return { enabled: false, url: 'http://homeassistant.local:8123', token: '' };
  }
}

export function saveHAConfig(config: HABrowserConfig): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
}

/**
 * Auto-initialize browser HA config from the server env vars.
 * Called at app startup — silently applies URL+token from .env if browser
 * config is blank or still has the old homeassistant.local default.
 * This enables the browser HA fallback without manual admin panel setup.
 */
export async function initHABrowserConfig(_apiUrl?: string, _apiKey?: string): Promise<void> {
  try {
    const current = getHAConfig();
    const isDefault = !current.url || current.url.includes('homeassistant.local');
    if (!isDefault && current.token) return; // already configured

    const data = await apiFetch<{ internalUrl: string | null; externalUrl: string | null; token: string | null }>(
      HA_ENV_URLS_PATH,
      { signal: AbortSignal.timeout(5000) },
    );
    const url = data?.internalUrl || data?.externalUrl;
    if (url && data.token) {
      saveHAConfig({ enabled: true, url, token: data.token });
    }
  } catch (err) {
    // HA es opcional: no rompe el arranque, pero el fallo debe quedar visible
    Logger.warn('[HA Browser] No se pudo auto-configurar desde el servidor', err);
  }
}

// ─── Core fetch ────────────────────────────────────────────────────────────

async function haFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const { url, token } = getHAConfig();
  const base = url.replace(/\/$/, '');
  const response = await fetch(`${base}${path}`, {
    ...init,
    headers: {
      'Authorization': `Bearer ${token}`,
      'Content-Type': 'application/json',
      ...(init.headers ?? {}),
    },
    signal: init.signal ?? AbortSignal.timeout(8000),
  });
  return response;
}

// ─── Test connection ────────────────────────────────────────────────────────

export async function testHAConnection(): Promise<{ ok: boolean; message: string }> {
  const config = getHAConfig();
  if (!config.url || !config.token) {
    return { ok: false, message: 'URL o token no configurados' };
  }
  try {
    const res = await haFetch('/api/');
    if (res.ok) {
      const data = await res.json() as { message?: string };
      return { ok: true, message: data.message || 'Conectado ✅' };
    }
    if (res.status === 401) return { ok: false, message: 'Token inválido (401)' };
    return { ok: false, message: `Error ${res.status}` };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Error de red';
    return { ok: false, message: msg };
  }
}

// ─── Get all states (para descubrir entity_ids) ───────────────────────────

export async function getHAStates(): Promise<Array<{ entity_id: string; state: string; attributes: Record<string, unknown> }>> {
  const res = await haFetch('/api/states');
  if (!res.ok) throw new Error(`Error ${res.status}`);
  return res.json();
}

// ─── Execute action ────────────────────────────────────────────────────────

export async function executeHAAction(action: HAAction, force = false): Promise<boolean> {
  const config = getHAConfig();
  if ((!force && !config.enabled) || !config.url || !config.token) return false;

  try {
    switch (action.type) {
      case 'increment_sensor':
        return await incrementSensor(action.entity_id, action.value ?? 0);

      case 'call_service': {
        if (!action.service) throw new Error('service requerido para call_service');
        return await callService(action.service, action.entity_id, action.data);
      }

      case 'toggle_entity': {
        const domain = action.entity_id.split('.')[0];
        return await callService(`${domain}.toggle`, action.entity_id);
      }

      case 'composite': {
        if (!action.actions?.length) throw new Error('actions requerido para composite');
        for (const nested of action.actions) {
          const ok = await executeHAAction(nested);
          if (!ok) return false;
        }
        return true;
      }

      case 'disable_automation_temporarily': {
        const minutes = action.value ?? 30;
        const turned = await callService('automation.turn_off', action.entity_id);
        if (!turned) return false;
        setTimeout(() => {
          callService('automation.turn_on', action.entity_id).catch(() => {
            console.warn(`[HA Browser] No se pudo reactivar automatización ${action.entity_id}`);
          });
        }, minutes * 60 * 1000);
        return true;
      }

      default:
        console.error('[HA Browser] Tipo de acción desconocido:', action.type);
        return false;
    }
  } catch (err) {
    console.error('[HA Browser] Error ejecutando acción:', err);
    return false;
  }
}

// ─── Private helpers ───────────────────────────────────────────────────────

async function incrementSensor(entityId: string, value: number): Promise<boolean> {
  // Leer valor actual
  const stateRes = await haFetch(`/api/states/${entityId}`);
  if (!stateRes.ok) throw new Error(`No se pudo leer ${entityId}: ${stateRes.status}`);

  const state = await stateRes.json() as { state: string; attributes: Record<string, unknown> };
  const current = parseFloat(state.state) || 0;
  const newValue = current + value;

  // Escribir nuevo valor
  const updateRes = await haFetch(`/api/states/${entityId}`, {
    method: 'POST',
    body: JSON.stringify({
      state: newValue,
      attributes: {
        ...state.attributes,
        unit_of_measurement: (state.attributes.unit_of_measurement as string) ?? 'min',
        friendly_name: (state.attributes.friendly_name as string) ?? entityId,
      },
    }),
  });

  if (!updateRes.ok) throw new Error(`No se pudo actualizar ${entityId}: ${updateRes.status}`);
  console.warn(`[HA Browser] ${entityId}: ${current} + ${value} = ${newValue}`);
  return true;
}

async function callService(
  service: string,
  entityId: string,
  data?: Record<string, unknown>,
): Promise<boolean> {
  const [domain, serviceName] = service.split('.');
  if (!domain || !serviceName) throw new Error(`Servicio inválido: ${service}`);

  // `script.turn_on` responde 200 apenas el script ARRANCA. Llamado como
  // servicio propio bloquea hasta que termina y devuelve no-2xx si un paso
  // falla, así un script roto no se da por activado (igual que el backend).
  const scriptObjectId = service === SCRIPT_TURN_ON_SERVICE
    ? SCRIPT_ENTITY_PATTERN.exec(entityId)?.[1]
    : undefined;

  const res = scriptObjectId
    ? await haFetch(`/api/services/script/${scriptObjectId}`, {
        method: 'POST',
        body: JSON.stringify(data?.variables ?? data ?? {}),
        signal: AbortSignal.timeout(HA_BROWSER_SCRIPT_TIMEOUT_MS),
      })
    : await haFetch(`/api/services/${domain}/${serviceName}`, {
        method: 'POST',
        body: JSON.stringify({ entity_id: entityId, ...data }),
      });

  if (!res.ok) throw new Error(`Error ${res.status} al llamar ${service}`);
  console.warn(`[HA Browser] Servicio ${service} ejecutado en ${entityId}`);
  return true;
}
