/**
 * Home Assistant Service
 * Servicio para ejecutar acciones en Home Assistant cuando se canjean premios
 */

export interface HomeAssistantAction {
  type: 'increment_sensor' | 'call_service' | 'toggle_entity' | 'disable_automation_temporarily' | 'composite';
  entity_id: string;
  value?: number;
  service?: string;
  data?: Record<string, any>;
  actions?: HomeAssistantAction[];
}

interface HomeAssistantEndpoint {
  name: 'cloud' | 'local' | 'legacy';
  baseUrl: string;
  token: string;
}

export class HomeAssistantService {
  private static getConfiguredEndpoints(): HomeAssistantEndpoint[] {
    const candidates: HomeAssistantEndpoint[] = [];

    const cloudUrl = process.env.HA_URL_CLOUD?.trim();
    const cloudToken = (process.env.HA_TOKEN_CLOUD || process.env.HA_TOKEN || '').trim();
    if (cloudUrl && cloudToken) {
      candidates.push({
        name: 'cloud',
        baseUrl: cloudUrl.replace(/\/$/, ''),
        token: cloudToken
      });
    }

    const localUrl = process.env.HA_URL_LOCAL?.trim();
    const localToken = (process.env.HA_TOKEN_LOCAL || process.env.HA_TOKEN || '').trim();
    if (localUrl && localToken) {
      candidates.push({
        name: 'local',
        baseUrl: localUrl.replace(/\/$/, ''),
        token: localToken
      });
    }

    const legacyUrl = process.env.HA_URL?.trim();
    const legacyToken = (process.env.HA_TOKEN || '').trim();
    if (legacyUrl && legacyToken) {
      candidates.push({
        name: 'legacy',
        baseUrl: legacyUrl.replace(/\/$/, ''),
        token: legacyToken
      });
    }

    // Deduplicate same URL+token combinations while preserving order.
    const deduped: HomeAssistantEndpoint[] = [];
    const seen = new Set<string>();
    for (const endpoint of candidates) {
      const key = `${endpoint.baseUrl}|${endpoint.token}`;
      if (!seen.has(key)) {
        seen.add(key);
        deduped.push(endpoint);
      }
    }

    return deduped;
  }

  private static hasConfiguredEndpoint(): boolean {
    return this.getConfiguredEndpoints().length > 0;
  }

  static async getConnectionStatus(): Promise<{
    configured: boolean;
    activeEndpoint: string | null;
    endpoints: Array<{ name: string; url: string; ok: boolean; status?: number; error?: string }>;
  }> {
    const endpoints = this.getConfiguredEndpoints();
    if (endpoints.length === 0) {
      return {
        configured: false,
        activeEndpoint: null,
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
          }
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
      endpoints: results
    };
  }

  private static async requestWithFallback(
    path: string,
    init: RequestInit
  ): Promise<Response> {
    const endpoints = this.getConfiguredEndpoints();

    if (endpoints.length === 0) {
      throw new Error('HA token/url not configured. Set HA_URL/HA_TOKEN or HA_URL_LOCAL+HA_URL_CLOUD with tokens.');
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
          }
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
    if (!this.hasConfiguredEndpoint()) {
      console.warn('⚠️  Home Assistant no configurado (HA_URL/HA_TOKEN o HA_URL_LOCAL/HA_URL_CLOUD), saltando acción');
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

      console.log(`📊 Incrementando ${entityId}: ${currentValue} + ${incrementValue} = ${newValue}`);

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

      console.log(`✅ Sensor ${entityId} actualizado a ${newValue}`);
      return true;
    } catch (error) {
      console.error(`❌ Error incrementando sensor ${entityId}:`, error);
      return false;
    }
  }

  /**
   * Llama a un servicio de Home Assistant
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
      
      const response = await this.requestWithFallback(`/api/services/${domain}/${serviceName}`, {
        method: 'POST',
        body: JSON.stringify({
          entity_id: entityId,
          ...data,
        }),
      });

      if (!response.ok) {
        throw new Error(`Error llamando servicio: ${response.statusText}`);
      }

      console.log(`✅ Servicio ${service} ejecutado en ${entityId}`);
      return true;
    } catch (error) {
      console.error(`❌ Error llamando servicio ${service}:`, error);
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
              console.log(`✅ Automatización ${entityId} reactivada tras ${minutes} min`);
            } else {
              console.warn(`⚠️  No se pudo reactivar automatización ${entityId} tras ${minutes} min`);
            }
          })
          .catch((error) => {
            console.error(`❌ Error reactivando automatización ${entityId}:`, error);
          });
      }, durationMs);

      console.log(`⏱️ Automatización ${entityId} desactivada por ${minutes} min`);
      return true;
    } catch (error) {
      console.error(`❌ Error desactivando temporalmente automatización ${entityId}:`, error);
      return false;
    }
  }
}
