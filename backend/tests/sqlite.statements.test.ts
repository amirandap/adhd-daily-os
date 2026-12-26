/**
 * Prepara contra SQLite cada consulta literal de `src/`, para que una consulta
 * solo válida en MySQL falle aquí y no en una instalación SQLite. Las que se
 * arman con `${...}` las cubren los tests de integración.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { toSqlite } from '../src/services/db/sqliteDialect.js';
import { openDatabase } from '../src/services/db/sqlitePool.js';

const SRC = join(__dirname, '..', 'src');
const IS_SQL = /^\s*(SELECT\s|INSERT\s+(IGNORE\s+)?INTO\s|UPDATE\s+[`\w]+\s+(\w+\s+)?SET\s|DELETE\s+FROM\s)/i;

function statements(): { where: string; sql: string }[] {
  const out: { where: string; sql: string }[] = [];
  const files = readdirSync(SRC, { recursive: true, encoding: 'utf8' })
    .filter(f => f.endsWith('.ts') && !f.startsWith(join('services', 'db')));
  for (const file of files) {
    const source = ts.createSourceFile(file, readFileSync(join(SRC, file), 'utf8'), ts.ScriptTarget.Latest, true);
    const visit = (node: ts.Node) => {
      const text = ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) ? node.text : null;
      // Los prefijos que se concatenan con `+` no son consultas completas.
      const partial = ts.isBinaryExpression(node.parent ?? node);
      // `GET_LOCK`/`RELEASE_LOCK` los resuelve el pool, no SQLite.
      if (text && IS_SQL.test(text) && !partial && !/_LOCK\(/.test(text)) {
        out.push({ where: `${file}:${source.getLineAndCharacterOfPosition(node.getStart()).line + 1}`, sql: text });
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
  return out;
}

describe('consultas de la app sobre SQLite', () => {
  it('todas las literales se preparan', () => {
    const db = openDatabase(':memory:');
    const all = statements();
    const failures = all.flatMap(({ where, sql }) => {
      try {
        db.prepare(toSqlite(sql));
        return [];
      } catch (error) {
        return [`${where}: ${(error as Error).message}`];
      }
    });
    db.close();
    expect(all.length).toBeGreaterThan(100);
    expect(failures).toEqual([]);
  });
});
