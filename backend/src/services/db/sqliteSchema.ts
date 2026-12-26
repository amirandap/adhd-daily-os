/**
 * Genera el esquema SQLite a partir de `db/schema.sql` (MySQL), que sigue siendo
 * la única fuente. Los triggers se escriben aparte: su sintaxis no se traduce.
 */
import { toSqlite } from './sqliteDialect.js';

const NOW = "strftime('%Y-%m-%d %H:%M:%S','now')";
const NOW_MS = "strftime('%Y-%m-%d %H:%M:%f','now')";

const TRIGGERS = `
CREATE TRIGGER IF NOT EXISTS trg_after_task_complete AFTER INSERT ON activity_log
WHEN NEW.type = 'task' AND NEW.action = 'complete'
BEGIN
  UPDATE child_stats SET tasks_completed = tasks_completed + 1,
    experience_points = experience_points + NEW.coins_change, last_activity_date = date(NEW.timestamp)
  WHERE child_id = NEW.child_id;
  UPDATE child_stats SET level = CAST(experience_points / 100 AS INTEGER) + 1 WHERE child_id = NEW.child_id;
  UPDATE child_stats SET current_streak = CASE
      WHEN last_activity_date = date(NEW.timestamp, '-1 day') THEN current_streak + 1
      WHEN last_activity_date = date(NEW.timestamp) THEN current_streak
      ELSE 1 END
  WHERE child_id = NEW.child_id;
  UPDATE child_stats SET best_streak = max(best_streak, current_streak) WHERE child_id = NEW.child_id;
END;
CREATE TRIGGER IF NOT EXISTS trg_after_task_uncomplete AFTER INSERT ON activity_log
WHEN NEW.type = 'task' AND NEW.action = 'uncomplete'
BEGIN
  UPDATE child_stats SET tasks_completed = max(0, tasks_completed - 1),
    experience_points = max(0, experience_points + NEW.coins_change), last_activity_date = date(NEW.timestamp)
  WHERE child_id = NEW.child_id;
  UPDATE child_stats SET level = CAST(experience_points / 100 AS INTEGER) + 1 WHERE child_id = NEW.child_id;
END;
CREATE TRIGGER IF NOT EXISTS trg_after_reward_redeem AFTER INSERT ON activity_log
WHEN NEW.type = 'reward' AND NEW.action = 'redeem'
BEGIN
  UPDATE child_stats SET rewards_redeemed = rewards_redeemed + 1, last_activity_date = date(NEW.timestamp)
  WHERE child_id = NEW.child_id;
END;
CREATE TRIGGER IF NOT EXISTS trg_after_child_insert AFTER INSERT ON children
BEGIN
  INSERT INTO child_stats (child_id, total_coins, tasks_completed, rewards_redeemed, current_streak, level)
  VALUES (NEW.id, 0, 0, 0, 0, 1);
END;
`;

const unquoteList = (list: string) => list.replace(/\s+DESC\b|\s+ASC\b|\(\d+\)/gi, '');

/** Funciones JSON de MariaDB usadas en los CHECK, en su forma de SQLite. */
const jsonChecks = (sql: string) => sql
  .replace(/json_length\(/gi, 'json_array_length(')
  .replace(/'ARRAY'/g, "'array'");

function column(line: string): { sql: string; name: string; onUpdate: string | null } {
  const name = /^`(\w+)`/.exec(line)![1];
  let sql = line
    .replace(/\s+COMMENT\s+'(?:[^'\\]|\\.|'')*'/i, '')
    .replace(/\s+(CHARACTER SET|COLLATE)\s+\w+/gi, '')
    .replace(/\s+unsigned\b/gi, '');
  const onUpdate = /\s+ON UPDATE current_timestamp(\((\d*)\))?/i.exec(sql);
  if (onUpdate) sql = sql.replace(onUpdate[0], '');
  sql = sql
    .replace(/DEFAULT current_timestamp\(3\)/i, `DEFAULT (${NOW_MS})`)
    .replace(/DEFAULT current_timestamp(\(\))?/i, `DEFAULT (${NOW})`)
    .replace(/DEFAULT uuid\(\)/i, 'DEFAULT (UUID())')
    .replace(/\benum\(([^)]*)\)(.*)$/i, (_m, values, rest) => `text${rest} CHECK (\`${name}\` IN (${values}))`)
    .replace(/\b\w*int(\(\d+\))?(.*?)\s+AUTO_INCREMENT\b/i, 'INTEGER PRIMARY KEY AUTOINCREMENT');
  // MySQL (modo estricto) rechaza lo que no cabe en un varchar; SQLite no, sin este CHECK.
  const max = /^`\w+`\s+(?:var)?char\((\d+)\)/i.exec(sql);
  if (max) sql += ` CHECK (length(\`${name}\`) <= ${max[1]})`;
  // MySQL compara texto sin distinguir mayúsculas (utf8mb4_unicode_ci).
  if (/^`\w+`\s+(var)?char|^`\w+`\s+\w*text/i.test(sql)) sql = sql.replace(/^(`\w+`\s+\w+(\(\d+\))?)/, '$1 COLLATE NOCASE');
  return { sql, name, onUpdate: onUpdate ? name : null };
}

function table(name: string, lines: string[]): string[] {
  const body: string[] = [];
  const indexes: string[] = [];
  const touched: string[] = [];
  const autoIncrement = lines.some(line => /AUTO_INCREMENT/i.test(line) && line.startsWith('`'));
  for (const raw of lines) {
    const line = raw.trim().replace(/,$/, '');
    let match: RegExpExecArray | null;
    if (!line || line.startsWith('--')) continue;
    if (line.startsWith('`')) {
      const col = column(line);
      body.push(jsonChecks(col.sql));
      if (col.onUpdate) touched.push(col.onUpdate);
    } else if ((match = /^PRIMARY KEY \((.*)\)/i.exec(line))) {
      if (!autoIncrement) body.push(`PRIMARY KEY (${unquoteList(match[1])})`);
    } else if ((match = /^UNIQUE KEY `(\w+)` \((.*)\)/i.exec(line))) {
      indexes.push(`CREATE UNIQUE INDEX IF NOT EXISTS \`${name}__${match[1]}\` ON \`${name}\` (${unquoteList(match[2])})`);
    } else if ((match = /^KEY `(\w+)` \((.*)\)/i.exec(line))) {
      indexes.push(`CREATE INDEX IF NOT EXISTS \`${name}__${match[1]}\` ON \`${name}\` (${unquoteList(match[2])})`);
    } else {
      body.push(jsonChecks(line));
    }
  }
  const create = `CREATE TABLE IF NOT EXISTS \`${name}\` (\n  ${body.join(',\n  ')}\n)`;
  // Sustituto de `ON UPDATE current_timestamp()`.
  const triggers = touched.map(col =>
    `CREATE TRIGGER IF NOT EXISTS \`${name}__touch_${col}\` AFTER UPDATE ON \`${name}\`\n` +
    `WHEN NEW.\`${col}\` IS OLD.\`${col}\`\nBEGIN UPDATE \`${name}\` SET \`${col}\` = ${NOW} WHERE rowid = NEW.rowid; END`);
  return [create, ...indexes, ...triggers];
}

export function toSqliteSchema(mysqlSchema: string): string {
  const out: string[] = [];
  const beforeTriggers = mysqlSchema.split(/^DELIMITER\b/m)[0];
  const tables = /CREATE TABLE(?: IF NOT EXISTS)? `(\w+)` \(\n([\s\S]*?)\n\)[^;]*;/g;
  for (const [, name, body] of beforeTriggers.matchAll(tables)) out.push(...table(name, body.split('\n').map(l => l.trim())));
  const seeds = beforeTriggers.replace(tables, '').match(/^INSERT [\s\S]*?;$/gm) ?? [];
  out.push(...seeds.map(seed => toSqlite(seed.replace(/;$/, ''))));
  return `${out.join(';\n')};\n${TRIGGERS}`;
}
