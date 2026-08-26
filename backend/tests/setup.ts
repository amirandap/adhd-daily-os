/**
 * Vitest global setup — BACKEND
 *
 * ⚠️  GUARD DE SEGURIDAD (no lo quites)
 *
 * El `backend/.env` de desarrollo local apunta a la base de datos de
 * PRODUCCIÓN (datos reales de una niña: activity_log, monedas, rutinas).
 * Un solo test de integración mal configurado ejecutando un DELETE/UPDATE
 * contra ese host corrompe datos reales e irrecuperables.
 *
 * Este archivo VALIDA el entorno del proceso de test y aborta la corrida
 * entera si apunta fuera de una base local `*_test`, antes de ejecutar un
 * solo test. Corre antes de cualquier import de código de la app.
 *
 * Los defaults seguros se fijan en `vitest.config.ts` (`test.env`), no acá:
 * un `process.env.X = ...` desde un setupFile no sobrevive al worker de
 * Vitest. Si querés cambiarlos, es ese archivo.
 *
 * Hoy no hay tests de integración contra MySQL (todo va con el pool
 * mockeado vía `vi.mock`). El guard existe justamente para el día en que
 * alguien los agregue.
 */

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '0.0.0.0']);

function abort(reason: string): never {
  const banner = '='.repeat(72);
  console.error(
    `\n${banner}\n` +
      `🛑 ABORTANDO LOS TESTS — configuración de base de datos insegura\n\n` +
      `${reason}\n\n` +
      `El .env de desarrollo de este repo apunta a la base de PRODUCCIÓN.\n` +
      `Correr tests contra ella puede destruir datos reales.\n\n` +
      `Los tests de este repo NO deben tocar MySQL: mockeá el pool con vi.mock.\n` +
      `Si de verdad necesitás un test de integración, levantá MySQL local y usá\n` +
      `una base cuyo nombre termine en "_test".\n${banner}\n`
  );
  // Salida dura: un throw dentro de un setupFile podría ser atrapado por un
  // reporter y dejar correr algún worker igual. Acá no queremos matices.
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
