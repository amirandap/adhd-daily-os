/**
 * Configuración de entorno para la aplicación
 */

// Interfaz para la configuración del entorno
export interface EnvironmentConfig {
  apiUrl: string;
  apiKey: string;
  logLevel: string;
  buildId: string;
  enableMocks: boolean;
  calendar: {
    defaultIcsUrl: string;
    refreshInterval: number; // minutos
  };
}

// Entornos disponibles
type Environment = 'development' | 'production' | 'test';

// Obtener el entorno actual usando Vite env flags
const NODE_ENV = (import.meta.env.DEV ? 'development' : import.meta.env.PROD ? 'production' : 'test') as Environment;

// Configuraciones por entorno
const configs = {
  development: {
    apiUrl: '', // Use relative URLs for Vite proxy in development
    apiKey: import.meta.env.VITE_API_KEY || '',
    logLevel: 'debug',
    buildId: 'dev',
    enableMocks: false,
    calendar: {
      defaultIcsUrl: '', // Se configurará en runtime
      refreshInterval: 15 // 15 minutos
    }
  },
  production: {
    apiUrl: import.meta.env.VITE_API_URL ?? '', // '' = mismo origen (nginx proxea /api)
    apiKey: import.meta.env.VITE_API_KEY || '',
    logLevel: 'warn',
    buildId: import.meta.env.VITE_BUILD_ID || 'unknown',
    enableMocks: false,
    calendar: {
      defaultIcsUrl: '', // Se configurará en runtime
      refreshInterval: 30 // 30 minutos en producción
    }
  },
  test: {
    apiUrl: import.meta.env.VITE_API_URL || 'http://localhost:3001',
    apiKey: import.meta.env.VITE_API_KEY || '',
    logLevel: 'debug',
    buildId: 'test',
    enableMocks: true,
    calendar: {
      defaultIcsUrl: '', // No configurado en test
      refreshInterval: 5 // 5 minutos para tests
    }
  }
};

// Exportar la configuración del entorno actual
export const environment: EnvironmentConfig = configs[NODE_ENV];