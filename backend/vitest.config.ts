import { configDefaults, defineConfig } from 'vitest/config';

/**
 * Variables de entorno del proceso de test.
 *
 * Se resuelven ACÁ (al cargar la config, en Node "de verdad") y no dentro de
 * `tests/setup.ts`, porque un `process.env.X = ...` desde un setupFile no
 * sobrevive al worker de Vitest — `test.env` es el canal soportado.
 *
 * Regla: si la variable ya viene del entorno, se respeta (así el guard de
 * `tests/setup.ts` puede detectarla y abortar si apunta a producción). Si no
 * viene, se usa un default seguro/local. Esto además neutraliza un
 * `dotenv.config()` accidental: dotenv nunca pisa una variable ya definida,
 * así que las credenciales reales del `.env` no llegan al proceso de test.
 *
 * Los "secretos" de abajo son placeholders de test — varios módulos
 * (middleware/auth.ts, services/better-auth.ts) lanzan al importarse si no
 * están definidos. Ninguno es un valor real.
 */
const SAFE_DEFAULTS: Record<string, string> = {
  NODE_ENV: 'test',
  MYSQL_HOST: '127.0.0.1',
  MYSQL_PORT: '3306',
  MYSQL_USER: 'test',
  MYSQL_PASSWORD: 'test',
  MYSQL_DATABASE: 'chichirutinas_test',
  JWT_SECRET: 'test-jwt-secret-not-a-real-secret',
  BETTER_AUTH_SECRET: 'test-better-auth-secret-not-a-real-secret',
  API_SECRET: 'test-api-secret-not-a-real-secret',
};

const env = Object.fromEntries(
  Object.entries(SAFE_DEFAULTS).map(([key, fallback]) => [key, process.env[key] ?? fallback])
);

export default defineConfig({
  test: {
    environment: 'node',
    env,
    // `tests/` vive FUERA de `src/` a propósito: el tsconfig del backend
    // compila `src/**/*` a `dist/`, así que dejar los tests ahí los
    // empaquetaría en el build de producción.
    include: ['tests/**/*.test.ts'],
    // Los tests de integración (MariaDB real) tienen su propia config:
    // `npm run test:integration` (ver vitest.integration.config.ts).
    exclude: [...configDefaults.exclude, 'tests/integration/**'],
    // El guard anti-producción vive acá y corre antes de cualquier import
    // de código de la app. Ver tests/setup.ts.
    setupFiles: ['./tests/setup.ts', './tests/supertestLoopback.ts'],
    restoreMocks: true,
    clearMocks: true,
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      reporter: ['text', 'html'],
    },
  },
});
