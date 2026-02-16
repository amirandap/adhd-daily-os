/**
 * Home Assistant Service
 * Servicio para ejecutar acciones en Home Assistant cuando se canjean premios
 */

export interface HomeAssistantAction {
  type: 'increment_sensor' | 'call_service' | 'toggle_entity';
  entity_id: string;
  value?: number;
  service?: string;
  data?: Record<string, any>;
}

export class HomeAssistantService {
  private static baseUrl = process.env.HA_URL || 'http://homeassistant.local:8123';
  private static token = process.env.HA_TOKEN || '';

  /**
   * Ejecuta una acción en Home Assistant
   */
  static async executeAction(action: HomeAssistantAction): Promise<boolean> {
    if (!this.token) {
      console.warn('⚠️  HA_TOKEN no configurado, saltando acción de Home Assistant');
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
      const currentStateResponse = await fetch(`${this.baseUrl}/api/states/${entityId}`, {
        headers: {
          'Authorization': `Bearer ${this.token}`,
          'Content-Type': 'application/json',
        },
      });

      if (!currentStateResponse.ok) {
        throw new Error(`Error obteniendo estado del sensor: ${currentStateResponse.statusText}`);
      }

      const currentState = await currentStateResponse.json();
      const currentValue = parseFloat(currentState.state) || 0;
      const newValue = currentValue + incrementValue;

      console.log(`📊 Incrementando ${entityId}: ${currentValue} + ${incrementValue} = ${newValue}`);

      // Actualizar el estado del sensor
      const updateResponse = await fetch(`${this.baseUrl}/api/states/${entityId}`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${this.token}`,
          'Content-Type': 'application/json',
        },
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
      
      const response = await fetch(`${this.baseUrl}/api/services/${domain}/${serviceName}`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${this.token}`,
          'Content-Type': 'application/json',
        },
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
}
