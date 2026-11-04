/**
 * Home Assistant Service
 * Servicio para ejecutar acciones en Home Assistant cuando se canjean premios
 *
 * Network mode (controlled via app_config.ha_network_mode in DB):
 *   'internal' - only use HA_URL_INTERNAL (LAN / homeassistant.local)
 *   'external' - only use HA_URL_EXTERNAL (cloud / Nabu Casa / public URL)
 *   'auto'     - try external first, then internal as fallback
 */

import { pool } from '../services/mysql.js';

import { logger } from '../utils/logger.js';
export interface HomeAssistantAction {
  type: 'increment_sensor' | 'call_service' | 'toggle_entity' | 'disable_automation_temporarily' | 'composite';
  entity_id: string;
  value?: number;
  service?: string;
  data?: Record<string, any>;
  actions?: HomeAssistantAction[];
}

interface HomeAssistantEndpoint {
  name: 'external' | 'internal';
  baseUrl: string;
  token: string;
}

export type HaNetworkMode = 'internal' | 'external' | 'auto';

/** Timeout por defecto de una petición a Home Assistant. */
export const HA_REQUEST_TIMEOUT_MS = 3000;

/**
 * Timeout de la llamada bloqueante a un script: Home Assistant no responde
 * hasta que el script termina, y los scripts de premios tienen delays (~10 s).
 */
export const HA_SCRIPT_TIMEOUT_MS = 30000;

const SCRIPT_TURN_ON_SERVICE = 'script.turn_on';
const SCRIPT_ENTITY_PATTERN = /^script\.([a-z0-9_]+)$/;

export class HomeAssistantService {
  /** Read ha_network_mode from DB. Falls back to 'auto' on any error. */
  static async getNetworkMode(): Promise<HaNetworkMode> {
    try {
      const [rows] = await pool.execute(
        "SELECT config_value FROM app_config WHERE config_key = 'ha_network_mode' LIMIT 1"
      ) as [Array<{ config_value: string }>, unknown];
      const val = rows[0]?.config_value?.trim() as HaNetworkMode | undefined;
      if (val === 'internal' || val === 'external' || val === 'auto') return val;
      return 'auto';
    } catch {
      return 'auto';
    }
  }

  /** Update ha_network_mode in DB. */
  static async setNetworkMode(mode: HaNetworkMode): Promise<void> {
    await pool.execute(
      "INSERT INTO app_config (config_key, config_value, description) VALUES ('ha_network_mode', ?, 'Which HA URL to use: internal | external | auto') ON DUPLICATE KEY UPDATE config_value = VALUES(config_value)",
      [mode]
    );
  }

  private static buildAllEndpoints(): HomeAssistantEndpoint[] {
    const token = process.env.HA_TOKEN?.trim() || '';
    const candidates: HomeAssistantEndpoint[] = [];

    const externalUrl = process.env.HA_URL_EXTERNAL?.trim();
    if (externalUrl && token) {
      candidates.push({ name: 'external', baseUrl: externalUrl.replace(/\/$/, ''), token });
    }

    const internalUrl = process.env.HA_URL_INTERNAL?.trim();
    if (internalUrl && token) {
      candidates.push({ name: 'internal', baseUrl: internalUrl.replace(/\/$/, ''), token });
    }

    // Deduplicate by URL
    const seen = new Set<string>();
    return candidates.filter(e => {
      if (seen.has(e.baseUrl)) return false;
      seen.add(e.baseUrl);
      return true;
    });
  }

  private static async getConfiguredEndpoints(): Promise<HomeAssistantEndpoint[]> {
    const all = this.buildAllEndpoints();
    if (all.length === 0) return [];

    const mode = await this.getNetworkMode();

    if (mode === 'external') return all.filter(e => e.name === 'external');
    if (mode === 'internal') return all.filter(e => e.name === 'internal');
    // 'auto': external first, then internal
    return [...all.filter(e => e.name === 'external'), ...all.filter(e => e.name === 'internal')];
  }

  private static async hasConfiguredEndpoint(): Promise<boolean> {
    return (await this.getConfiguredEndpoints()).length > 0;
  }

  static async getConnectionStatus(): Promise<{
    configured: boolean;
    activeEndpoint: string | null;
    networkMode: HaNetworkMode;
    endpoints: Array<{ name: string; url: string; ok: boolean; status?: number; error?: string }>;
  }> {
    const mode = await this.getNetworkMode();
    const endpoints = await this.getConfiguredEndpoints();
    if (endpoints.length === 0) {
      return {
        configured: false,
        activeEndpoint: null,
        networkMode: mode,
        endpoints: []
      };
    }

    const results: Array<{ name: string; url: string; ok: boolean; status?: number; error?: string }> = [];

    for (const endpoint of endpoints) {
      try {
        const response = await fetch(`${endpoint.baseUrl}/api/`, {
          headers: {
            'Authorization': `Bearer ${endpoint.token}`,
            'Content-Type': 'application/json'
          },
          signal: AbortSignal.timeout(HA_REQUEST_TIMEOUT_MS),
        });

        results.push({
          name: endpoint.name,
          url: endpoint.baseUrl,
          ok: response.ok,
          status: response.status
        });
      } catch (error) {
        results.push({
          name: endpoint.name,
          url: endpoint.baseUrl,
          ok: false,
          error: error instanceof Error ? error.message : 'Unknown error'
        });
      }
    }

    const active = results.find(r => r.ok);

    return {
      configured: true,
      activeEndpoint: active?.name || null,
      networkMode: mode,
      endpoints: results
    };
  }

  private static async requestWithFallback(
    path: string,
    init: RequestInit,
    timeoutMs: number = HA_REQUEST_TIMEOUT_MS
  ): Promise<Response> {
    const endpoints = await this.getConfiguredEndpoints();

    if (endpoints.length === 0) {
      throw new Error('HA token/url not configured. Set HA_URL_INTERNAL / HA_URL_EXTERNAL with HA_TOKEN.');
    }

    const errors: string[] = [];

    for (const endpoint of endpoints) {
      try {
        const response = await fetch(`${endpoint.baseUrl}${path}`, {
          ...init,
          headers: {
            'Authorization': `Bearer ${endpoint.token}`,
            'Content-Type': 'application/json',
            ...(init.headers || {})
          },
          signal: AbortSignal.timeout(timeoutMs),
        });

        if (response.ok) {
          return response;
        }

        errors.push(`${endpoint.name}:${response.status} ${response.statusText}`);
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Unknown error';
        errors.push(`${endpoint.name}:${message}`);
      }
    }

    throw new Error(`All Home Assistant endpoints failed -> ${errors.join(' | ')}`);
  }

  /**
   * Ejecuta una acción en Home Assistant
   */
  static async executeAction(action: HomeAssistantAction): Promise<boolean> {
    if (!(await this.hasConfiguredEndpoint())) {
      console.warn('⚠️  Home Assistant no configurado (HA_URL_INTERNAL / HA_URL_EXTERNAL), saltando acción');
      return false;
    }

    try {
      switch (action.type) {
        case 'increment_sensor':
          return await this.incrementSensor(action.entity_id, action.value || 0);
        
        case 'call_service':
          if (!action.service) {
            throw new Error('service is required for call_service action');
          }
          return await this.callService(action.service, action.entity_id, action.data);
        
        case 'toggle_entity':
          return await this.toggleEntity(action.entity_id);

        case 'disable_automation_temporarily':
          return await this.disableAutomationTemporarily(action.entity_id, action.value || 30);

        case 'composite':
          if (!action.actions || action.actions.length === 0) {
            throw new Error('actions is required for composite action');
          }

          for (const nestedAction of action.actions) {
            const ok = await this.executeAction(nestedAction);
            if (!ok) {
              return false;
            }
          }
          return true;
        
        default:
          console.error('❌ Tipo de acción desconocido:', action.type);
          return false;
      }
    } catch (error) {
      console.error('❌ Error ejecutando acción de Home Assistant:', error);
      return false;
    }
  }

  /**
   * Incrementa el valor de un sensor numérico
   * Usa el servicio input_number.increment o actualiza el estado directamente
   */
  private static async incrementSensor(entityId: string, incrementValue: number): Promise<boolean> {
    try {
      // Primero obtener el valor actual
      const currentStateResponse = await this.requestWithFallback(`/api/states/${entityId}`, {
        method: 'GET'
      });

      if (!currentStateResponse.ok) {
        throw new Error(`Error obteniendo estado del sensor: ${currentStateResponse.statusText}`);
      }

      const currentState = await currentStateResponse.json();
      const currentValue = parseFloat(currentState.state) || 0;
      const newValue = currentValue + incrementValue;

      logger.info(`📊 Incrementando ${entityId}: ${currentValue} + ${incrementValue} = ${newValue}`);

      // Actualizar el estado del sensor
      const updateResponse = await this.requestWithFallback(`/api/states/${entityId}`, {
        method: 'POST',
        body: JSON.stringify({
          state: newValue,
          attributes: {
            ...currentState.attributes,
            unit_of_measurement: currentState.attributes?.unit_of_measurement || 'min',
            friendly_name: currentState.attributes?.friendly_name || entityId,
          },
        }),
      });

      if (!updateResponse.ok) {
        throw new Error(`Error actualizando sensor: ${updateResponse.statusText}`);
      }

      logger.info(`✅ Sensor ${entityId} actualizado a ${newValue}`);
      return true;
    } catch (error) {
      console.error(`❌ Error incrementando sensor ${entityId}:`, error);
      return false;
    }
  }

  /**
   * Llama a un servicio de Home Assistant.
   *
   * `script.turn_on` responde 200 apenas el script ARRANCA, así que un script
   * que falla a mitad de camino quedaba reportado como ejecutado. Para una
   * entidad `script.<object_id>` se llama al script como servicio propio
   * (`/api/services/script/<object_id>`), que bloquea hasta que termina y
   * devuelve no-2xx si un paso falla.
   */
  private static async callService(
    service: string,
    entityId: string,
    data?: Record<string, any>
  ): Promise<boolean> {
    try {
      const [domain, serviceName] = service.split('.');

      if (!domain || !serviceName) {
        throw new Error(`Formato de servicio inválido: ${service}`);
      }

      const scriptObjectId = service === SCRIPT_TURN_ON_SERVICE
        ? SCRIPT_ENTITY_PATTERN.exec(entityId)?.[1]
        : undefined;

      const response = scriptObjectId
        ? await this.requestWithFallback(`/api/services/script/${scriptObjectId}`, {
            method: 'POST',
            // script.turn_on recibe las variables bajo `variables`; el script
            // llamado como servicio las recibe directo en el body.
            body: JSON.stringify(data?.variables ?? data ?? {}),
          }, HA_SCRIPT_TIMEOUT_MS)
        : await this.requestWithFallback(`/api/services/${domain}/${serviceName}`, {
            method: 'POST',
            body: JSON.stringify({
              entity_id: entityId,
              ...data,
            }),
          });

      if (!response.ok) {
        throw new Error(`Error llamando servicio: ${response.statusText}`);
      }

      logger.info(`✅ Servicio ${service} ejecutado en ${entityId}`);
      return true;
    } catch (error) {
      console.error(`❌ Error llamando servicio ${service} en ${entityId}:`, error);
      return false;
    }
  }

  /**
   * Toggle de una entidad (switch, light, etc.)
   */
  private static async toggleEntity(entityId: string): Promise<boolean> {
    try {
      const domain = entityId.split('.')[0];
      return await this.callService(`${domain}.toggle`, entityId);
    } catch (error) {
      console.error(`❌ Error haciendo toggle de ${entityId}:`, error);
      return false;
    }
  }

  /**
   * Desactiva una automatización y la reactiva después de N minutos.
   */
  private static async disableAutomationTemporarily(entityId: string, minutes: number): Promise<boolean> {
    try {
      const durationMs = Math.max(1, minutes) * 60 * 1000;
      const turnedOff = await this.callService('automation.turn_off', entityId);

      if (!turnedOff) {
        return false;
      }

      setTimeout(() => {
        this.callService('automation.turn_on', entityId)
          .then((ok) => {
            if (ok) {
              logger.info(`✅ Automatización ${entityId} reactivada tras ${minutes} min`);
            } else {
              console.warn(`⚠️  No se pudo reactivar automatización ${entityId} tras ${minutes} min`);
            }
          })
          .catch((error) => {
            console.error(`❌ Error reactivando automatización ${entityId}:`, error);
          });
      }, durationMs);

      logger.info(`⏱️ Automatización ${entityId} desactivada por ${minutes} min`);
      return true;
    } catch (error) {
      console.error(`❌ Error desactivando temporalmente automatización ${entityId}:`, error);
      return false;
    }
  }
}
