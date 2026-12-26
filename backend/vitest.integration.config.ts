import { defineConfig } from 'vitest/config';

/**
 * Config de los tests de INTEGRACIÓN (MariaDB/MySQL real, concurrencia real).
 *
 *   INTEGRATION_DB_URL='mysql://user:pass@127.0.0.1:3317/chichi_int_test' \
 *     npm run test:integration
 *
 * Sin `INTEGRATION_DB_URL` los tests se saltan (y el CI normal ni los incluye:
 * `vitest.config.ts` excluye tests/integration). La base debe ser LOCAL y su
 * nombre terminar en `_test`: `tests/setup.ts` y el globalSetup abortan si no.
 * El globalSetup BORRA Y RECREA el esquema de esa base en cada corrida.
 */
const raw = process.env.INTEGRATION_DB_URL;
const sqlitePath = raw?.startsWith('sqlite:') ? raw.slice('sqlite:'.length) : null;
const url = raw && !sqlitePath ? new URL(raw) : null;

const env: Record<string, string> = {
  NODE_ENV: 'test',
  JWT_SECRET: 'test-jwt-secret-not-a-real-secret',
  BETTER_AUTH_SECRET: 'test-better-auth-secret-not-a-real-secret',
  API_SECRET: 'test-api-secret-not-a-real-secret',
  ...(sqlitePath ? { DB_CLIENT: 'sqlite', SQLITE_PATH: sqlitePath } : {}),
  ...(url
    ? {
        MYSQL_HOST: url.hostname,
        MYSQL_PORT: url.port || '3306',
        MYSQL_USER: decodeURIComponent(url.username),
        MYSQL_PASSWORD: decodeURIComponent(url.password),
        MYSQL_DATABASE: url.pathname.replace(/^\//, ''),
      }
    : { MYSQL_HOST: '127.0.0.1', MYSQL_PORT: '3306', MYSQL_USER: 'test', MYSQL_PASSWORD: 'test', MYSQL_DATABASE: 'chichirutinas_test' }),
};

export default defineConfig({
  test: {
    environment: 'node',
    env,
    include: ['tests/integration/**/*.int.test.ts'],
    setupFiles: ['./tests/setup.ts', './tests/supertestLoopback.ts'],
    globalSetup: raw ? ['./tests/integration/globalSetup.ts'] : [],
    // Todos comparten una sola base: un archivo a la vez.
    fileParallelism: false,
    testTimeout: 60_000,
    hookTimeout: 120_000,
  },
});
