/**
 * Traduce el SQL de MySQL que usa la app a SQLite. Cubre solo lo que el código
 * usa; `tests/sqlite.statements.test.ts` prepara cada consulta contra SQLite.
 */
const LITERAL = /('(?:[^'\\]|\\.|'')*')/;

const NOW_EXPR = String.raw`(NOW\(\)|UTC_TIMESTAMP\(\)|UTC_DATE\(\)|CURRENT_DATE|CURDATE\(\))`;
const AMOUNT = String.raw`(\?|\d+)`;
const UNIT = String.raw`(SECOND|MINUTE|HOUR|DAY|WEEK|MONTH)`;

type Rule = [RegExp, string | ((...groups: string[]) => string)];

/** Reglas sobre el SQL fuera de literales. */
const RULES: Rule[] = [
  [/\bINSERT\s+IGNORE\b/gi, 'INSERT OR IGNORE'],
  [/\s+FOR\s+UPDATE\b/gi, ''],
  [/<=>/g, 'IS'],
  [/\bTRUNCATE\s+TABLE\b/gi, 'DELETE FROM'],
  [/\bSET\s+FOREIGN_KEY_CHECKS\s*=\s*0\b/gi, 'PRAGMA foreign_keys = OFF'],
  [/\bSET\s+FOREIGN_KEY_CHECKS\s*=\s*1\b/gi, 'PRAGMA foreign_keys = ON'],
  [new RegExp(`${NOW_EXPR}\\s*([-+])\\s*INTERVAL\\s+${AMOUNT}\\s+${UNIT}`, 'gi'),
    (now, sign, n, unit) => `DATE_SHIFT(${now}, ${sign === '-' ? -1 : 1}, ${n}, '${unit.toUpperCase()}')`],
  [new RegExp(`\\bDATE_(ADD|SUB)\\(([^()]*(?:\\([^()]*\\))?[^(),]*),\\s*INTERVAL\\s+${AMOUNT}\\s+${UNIT}\\)`, 'gi'),
    (op, expr, n, unit) => `DATE_SHIFT(${expr.trim()}, ${op.toUpperCase() === 'SUB' ? -1 : 1}, ${n}, '${unit.toUpperCase()}')`],
  [/\bTIMESTAMPDIFF\(\s*(MICROSECOND|SECOND|MINUTE|HOUR|DAY)\s*,/gi, (unit) => `TIMESTAMPDIFF('${unit.toUpperCase()}',`],
  [/\bCURRENT_DATE\b(?!\()/gi, 'CURDATE()'],
];

function upsert(sql: string): string {
  const match = /\bON\s+DUPLICATE\s+KEY\s+UPDATE\b/i.exec(sql);
  if (!match) return sql;
  const head = sql.slice(0, match.index);
  const tail = sql.slice(match.index + match[0].length).replace(/\bVALUES\s*\(\s*`?(\w+)`?\s*\)/gi, 'excluded.$1');
  // SQLite exige un WHERE para no confundir `ON CONFLICT` con el ON de un JOIN.
  const guard = /\bSELECT\b/i.test(head) && !/\bWHERE\b/i.test(head) ? 'WHERE true ' : '';
  return `${head}${guard}ON CONFLICT DO UPDATE SET${tail}`;
}

export function toSqlite(sql: string): string {
  // Los literales se apartan para que las reglas no los toquen.
  const literals: string[] = [];
  let code = sql
    .split(LITERAL)
    .map((part, i) => (i % 2 ? `⟦${literals.push(part) - 1}⟧` : part))
    .join('');
  for (const [pattern, replacement] of RULES) {
    code = typeof replacement === 'string'
      ? code.replace(pattern, replacement)
      : code.replace(pattern, (...args) => replacement(...(args.slice(1, -2) as string[])));
  }
  return upsert(code).replace(/⟦(\d+)⟧/g, (_m, i) => literals[Number(i)]);
}
