/**
 * Configuración de entorno para la aplicación
 */

// Interfaz para la configuración del entorno
export interface EnvironmentConfig {
  apiUrl: string;
  logLevel: string;
  enableMocks: boolean;
  airtableBaseId: string;
  airtableToken: string;
  calendar: {
    defaultIcsUrl: string;
    refreshInterval: number; // minutos
  };
}

// Entornos disponibles
type Environment = 'development' | 'production' | 'test';

// Obtener el entorno actual
const NODE_ENV = process.env.NODE_ENV as Environment || 'development';

// Configuraciones por entorno
const configs = {
  development: {
    apiUrl: import.meta.env.VITE_API_URL || 'http://localhost:3001',
    logLevel: 'debug',
    enableMocks: false,
    airtableBaseId: 'appXXXXXXXXXXXXXX',
    airtableToken: 'REMOVED_TOKEN',
    calendar: {
      defaultIcsUrl: '', // Se configurará en runtime
      refreshInterval: 15 // 15 minutos
    }
  },
  production: {
    apiUrl: import.meta.env.VITE_API_URL || 'https://app.example.com',
    logLevel: 'warn',
    enableMocks: false,
    airtableBaseId: 'appXXXXXXXXXXXXXX',
    airtableToken: 'REMOVED_TOKEN',
    calendar: {
      defaultIcsUrl: '', // Se configurará en runtime
      refreshInterval: 30 // 30 minutos en producción
    }
  },
  test: {
    apiUrl: import.meta.env.VITE_API_URL || 'http://localhost:3001',
    logLevel: 'debug',
    enableMocks: true,
    airtableBaseId: 'appXXXXXXXXXXXXXX',
    airtableToken: 'REMOVED_TOKEN',
    calendar: {
      defaultIcsUrl: '', // No configurado en test
      refreshInterval: 5 // 5 minutos para tests
    }
  }
};

// Exportar la configuración del entorno actual
export const environment: EnvironmentConfig = configs[NODE_ENV];