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
}

// Entornos disponibles
type Environment = 'development' | 'production' | 'test';

// Obtener el entorno actual
const NODE_ENV = process.env.NODE_ENV as Environment || 'development';

// Configuraciones por entorno
const configs = {
  development: {
    apiUrl: 'https://chichirutinas-api.chichi2026.workers.dev', // Cloudflare Worker
    logLevel: 'debug',
    enableMocks: false,
    airtableBaseId: 'appXXXXXXXXXXXXXX',
    airtableToken: 'REMOVED_TOKEN',
  },
  production: {
    apiUrl: 'https://chichirutinas-api.chichi2026.workers.dev', // Cloudflare Worker
    logLevel: 'warn',
    enableMocks: false,
    airtableBaseId: 'appXXXXXXXXXXXXXX',
    airtableToken: 'REMOVED_TOKEN',
  },
  test: {
    apiUrl: 'http://localhost:3001',
    logLevel: 'debug',
    enableMocks: true,
    airtableBaseId: 'appXXXXXXXXXXXXXX',
    airtableToken: 'REMOVED_TOKEN',
  }
};

// Exportar la configuración del entorno actual
export const environment: EnvironmentConfig = configs[NODE_ENV];