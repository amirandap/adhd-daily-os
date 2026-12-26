/** Lo mínimo de `node:sqlite` (Node ≥ 22.13) que se usa; `@types/node` 20 no lo trae. */
export interface SqliteColumn { name: string; type: string | null }
export interface SqliteStatement {
  all(...params: unknown[]): Record<string, unknown>[];
  run(...params: unknown[]): { changes: number | bigint; lastInsertRowid: number | bigint };
  columns(): SqliteColumn[];
}
export interface SqliteDatabase {
  exec(sql: string): void;
  prepare(sql: string): SqliteStatement;
  function(name: string, fn: (...args: unknown[]) => unknown): void;
  function(name: string, options: { varargs: boolean }, fn: (...args: unknown[]) => unknown): void;
  close(): void;
}
