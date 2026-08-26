/**
 * Vitest global setup — FRONTEND
 *
 * ⚠️  GUARD DE SEGURIDAD (no lo quites)
 *
 * Mismo guard que `backend/tests/setup.ts`. El frontend no habla con MySQL
 * directamente, pero el guard se aplica al proceso de test entero: si
 * alguien alguna vez agrega un test que levanta el backend o importa el
 * pool, esta corrida aborta antes de tocar la base de PRODUCCIÓN a la que
 * apunta el `.env` de desarrollo local.
 *
 * Además fija defaults seguros: como `dotenv` nunca pisa una variable ya
 * definida, esto neutraliza cualquier carga accidental del `.env` real.
 */

const SAFE_DEFAULTS: Record<string, string> = {
  NODE_ENV: 'test',
  MYSQL_HOST: '127.0.0.1',
  MYSQL_DATABASE: 'chichirutinas_test',
};

for (const [key, value] of Object.entries(SAFE_DEFAULTS)) {
  if (!process.env[key]) process.env[key] = value;
}

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '0.0.0.0']);

function abort(reason: string): never {
  const banner = '='.repeat(72);
  console.error(
    `\n${banner}\n` +
      `🛑 ABORTANDO LOS TESTS — configuración de base de datos insegura\n\n` +
      `${reason}\n\n` +
      `El .env de desarrollo de este repo apunta a la base de PRODUCCIÓN.\n` +
      `Correr tests contra ella puede destruir datos reales.\n${banner}\n`
  );
  process.exit(1);
}

const host = String(process.env.MYSQL_HOST);
if (!LOCAL_HOSTS.has(host)) {
  abort(`MYSQL_HOST="${host}" no es local (permitidos: ${[...LOCAL_HOSTS].join(', ')}).`);
}

const database = String(process.env.MYSQL_DATABASE);
if (!database.endsWith('_test')) {
  abort(`MYSQL_DATABASE="${database}" no termina en "_test".`);
}
