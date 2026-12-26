/**
 * Base SQLite de ejemplo, con la familia de demostración de `db/seed-demo.sql`.
 *
 *   npm run sqlite:demo         copia `db/demo.sqlite` a la base local (no sobrescribe)
 *   npm run sqlite:demo:build   regenera `db/demo.sqlite` tras cambiar el esquema o el seed
 *
 * La ruta de la base local se cambia con SQLITE_PATH.
 */
import 'dotenv/config';
import { constants, copyFileSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createSqlitePool } from '../src/services/db/sqlitePool.js';

const EXAMPLE = fileURLToPath(new URL('../db/demo.sqlite', import.meta.url));
const SEED = new URL('../db/seed-demo.sql', import.meta.url);

async function build(): Promise<void> {
  rmSync(EXAMPLE, { force: true });
  const statements = readFileSync(SEED, 'utf8')
    .replace(/^\s*--.*$/gm, '')
    .split(/;\s*$/m)
    .map(statement => statement.trim())
    .filter(statement => statement && !/^(USE|SET)\b/i.test(statement));
  const pool = createSqlitePool(EXAMPLE);
  // Un solo archivo, sin `-wal` al lado, para poder versionarlo y copiarlo.
  for (const statement of [...statements, 'PRAGMA journal_mode = DELETE', 'VACUUM']) {
    await pool.execute(statement);
  }
  await pool.end();
  console.log(`Ejemplo regenerado en ${EXAMPLE}`);
}

function install(): void {
  const path = process.env.SQLITE_PATH?.trim() || 'data/chichirutinas.db';
  mkdirSync(dirname(path), { recursive: true });
  try {
    copyFileSync(EXAMPLE, path, constants.COPYFILE_EXCL);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
    throw new Error(`Ya existe ${path}: muévelo o usa otro SQLITE_PATH`, { cause: error });
  }
  console.log(`Demo copiada a ${path}: demo@example.com / demo-password, niño "Demo" con PIN 1234`);
}

if (process.argv.includes('--build')) await build();
else install();
