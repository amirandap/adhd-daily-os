/**
 * Prepara contra SQLite cada consulta literal de `src/`, para que una consulta
 * solo válida en MySQL falle aquí y no en una instalación SQLite. Las que se
 * arman con `${...}` las cubren los tests de integración.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from '@babel/parser';
import { describe, expect, it } from 'vitest';
import { toSqlite } from '../src/services/db/sqliteDialect.js';
import { openDatabase } from '../src/services/db/sqlitePool.js';

const SRC = join(__dirname, '..', 'src');
const IS_SQL = /^\s*(SELECT\s|INSERT\s+(IGNORE\s+)?INTO\s|UPDATE\s+[`\w]+\s+(\w+\s+)?SET\s|DELETE\s+FROM\s)/i;

interface AstNode {
  type: string;
  value?: unknown;
  expressions?: unknown[];
  quasis?: { value: { cooked?: string } }[];
  loc?: { start: { line: number } };
}

const isNode = (node: unknown): node is AstNode =>
  typeof node === 'object' && node !== null && typeof (node as AstNode).type === 'string';

/** Texto de un literal sin interpolaciones, o null. */
function literalText(node: AstNode): string | null {
  if (node.type === 'StringLiteral') return node.value as string;
  if (node.type === 'TemplateLiteral' && !node.expressions?.length) return node.quasis?.[0]?.value.cooked ?? null;
  return null;
}

function statements(): { where: string; sql: string }[] {
  const out: { where: string; sql: string }[] = [];
  const files = readdirSync(SRC, { recursive: true, encoding: 'utf8' })
    .filter(f => f.endsWith('.ts') && !f.startsWith(join('services', 'db')));
  for (const file of files) {
    const { program } = parse(readFileSync(join(SRC, file), 'utf8'), { sourceType: 'module', plugins: ['typescript'] });
    const visit = (node: unknown, parentType: string): void => {
      if (Array.isArray(node)) return node.forEach(child => visit(child, parentType));
      if (!isNode(node)) return;
      const text = literalText(node);
      // Los prefijos que se concatenan con `+` no son consultas completas.
      const partial = parentType === 'BinaryExpression' || parentType === 'AssignmentExpression';
      // `GET_LOCK`/`RELEASE_LOCK` los resuelve el pool, no SQLite.
      if (text && IS_SQL.test(text) && !partial && !/_LOCK\(/.test(text)) {
        out.push({ where: `${file}:${node.loc?.start.line}`, sql: text });
      }
      Object.values(node).forEach(child => visit(child, node.type));
    };
    visit(program, '');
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
