/**
 * Configuración de entorno para la aplicación
 */

// Entornos disponibles
type Environment = 'development' | 'production' | 'test';

// Obtener el entorno actual
const NODE_ENV = process.env.NODE_ENV as Environment || 'development';

// Configuraciones por entorno
const configs = {
  development: {
    apiUrl: 'http://localhost:3001',
    logLevel: 'debug',
    enableMocks: false,
  },
  production: {
    apiUrl: '/api', // En producción usamos path relativo, asumiendo que está desplegado en el mismo servidor
    logLevel: 'warn',
    enableMocks: false,
  },
  test: {
    apiUrl: 'http://localhost:3001',
    logLevel: 'debug',
    enableMocks: true,
  }
};

// Exportar la configuración del entorno actual
export const environment = configs[NODE_ENV];