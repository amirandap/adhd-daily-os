/**
 * Tests de `src/utils/streak.ts` → `bumpStreakOnTaskComplete`.
 *
 * ⚠️  ALCANCE — leé esto antes de confiar en la cobertura.
 *
 * La lógica del streak (hoy → no incrementa, ayer → +1, gap → resetea a 1,
 * best_streak se conserva) NO vive en TypeScript: vive dentro de un
 * `ON DUPLICATE KEY UPDATE` de MySQL, con `CURDATE()` y la semántica de
 * evaluación izquierda→derecha del `SET`. Con el pool mockeado no hay motor
 * SQL que evalúe esas ramas, así que estos tests NO pueden verificar el
 * resultado numérico del streak.
 *
 * Lo que SÍ verifican, y que igual atrapa las regresiones reales que este
 * archivo puede sufrir:
 *   · Que sea UN solo statement atómico (sin read-then-write → sin race
 *     entre requests concurrentes).
 *   · Que las tres ramas del CASE sigan existiendo con la semántica correcta.
 *   · Que `best_streak` use GREATEST (nunca se pierde el récord histórico).
 *   · Que `current_streak` se recalcule ANTES que `best_streak` en el SET —
 *     invertir ese orden rompería el récord en silencio.
 *   · Que el child_id viaje como parámetro (sin interpolación → sin SQLi).
 *
 * La verificación semántica de verdad requiere un MySQL de integración con
 * base `*_test`. Está anotada como pendiente en el resumen de la tarea.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

const execute = vi.fn().mockResolvedValue([{ affectedRows: 1 }, []]);

vi.mock('../src/services/database.js', () => ({
  pool: { execute: (...args: unknown[]) => execute(...args) },
}));

const { bumpStreakOnTaskComplete } = await import('../src/utils/streak.js');

/** SQL con espacios normalizados, para que el formato no rompa los tests. */
function streakCall() {
  // La primera query (si hay) solo resuelve el día local de la rutina.
  return execute.mock.calls.find(([sql]) => /child_stats/.test(String(sql)));
}
function sqlOf(): string {
  return String(streakCall()?.[0] ?? '').replace(/\s+/g, ' ').trim();
}

beforeEach(() => {
  execute.mockClear();
  execute.mockResolvedValue([{ affectedRows: 1 }, []]);
});

describe('bumpStreakOnTaskComplete', () => {
  it('hace UNA sola query atómica (sin leer-y-después-escribir)', async () => {
    // Un SELECT previo seguido de UPDATE abriría una race: dos tareas
    // completadas a la vez leerían el mismo current_streak y una pisaría a la otra.
    await bumpStreakOnTaskComplete(2);
    expect(execute.mock.calls.filter(([sql]) => /child_stats/.test(String(sql)))).toHaveLength(1);
  });

  it('pasa el child_id como parámetro, nunca interpolado en el SQL', async () => {
    await bumpStreakOnTaskComplete(2);
    const params = streakCall()![1] as unknown[];
    expect(params[0]).toBe(2);
    // Hoy/ayer son días locales de la rutina, vinculados como parámetros.
    expect(params.slice(1)).toEqual([expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/), expect.any(String), expect.any(String), expect.any(String)]);
    expect(sqlOf()).not.toContain(' 2)');
  });

  it('escribe en child_stats con upsert (INSERT ... ON DUPLICATE KEY UPDATE)', async () => {
    await bumpStreakOnTaskComplete(2);
    const sql = sqlOf();
    expect(sql).toMatch(/INSERT INTO child_stats/i);
    expect(sql).toMatch(/ON DUPLICATE KEY UPDATE/i);
  });

  it('la fila nueva arranca en streak 1 (primera tarea de la vida)', async () => {
    await bumpStreakOnTaskComplete(2);
    expect(sqlOf()).toMatch(/VALUES \(\?, 1, 1, \?\)/i);
  });

  it('completar DOS VECES el mismo día no incrementa el streak', async () => {
    // Rama: last_activity_date = hoy local → current_streak (sin cambio).
    await bumpStreakOnTaskComplete(2);
    expect(sqlOf()).toMatch(
      /WHEN last_activity_date = \? THEN current_streak\b(?!\s*\+)/i
    );
  });

  it('completar hoy habiendo completado AYER incrementa el streak en 1', async () => {
    await bumpStreakOnTaskComplete(2);
    expect(sqlOf()).toMatch(
      /WHEN last_activity_date = \? THEN current_streak \+ 1/i
    );
  });

  it('un hueco de 2+ días resetea el streak a 1 (rama ELSE)', async () => {
    await bumpStreakOnTaskComplete(2);
    expect(sqlOf()).toMatch(/ELSE 1 END/i);
  });

  it('best_streak se conserva con GREATEST: un reset nunca borra el récord', async () => {
    await bumpStreakOnTaskComplete(2);
    expect(sqlOf()).toMatch(/best_streak = GREATEST\(best_streak, current_streak\)/i);
  });

  it('recalcula current_streak ANTES de best_streak (el orden del SET es load-bearing)', async () => {
    // MySQL evalúa el SET de izquierda a derecha: best_streak debe ver el
    // current_streak YA actualizado. Invertirlo dejaría el récord un día atrás.
    await bumpStreakOnTaskComplete(2);
    const sql = sqlOf();
    const posCurrent = sql.indexOf('current_streak = CASE');
    const posBest = sql.indexOf('best_streak = GREATEST');
    expect(posCurrent).toBeGreaterThan(-1);
    expect(posBest).toBeGreaterThan(posCurrent);
  });

  it('usa el día LOCAL: a las 22:00 en Santo Domingo (02:00 UTC) "hoy" sigue siendo el día local', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-10-18T02:00:00Z')); // 17-oct 22:00 en Santo Domingo
    try {
      await bumpStreakOnTaskComplete(2);
    } finally {
      vi.useRealTimers();
    }
    expect(streakCall()![1]).toEqual([2, '2026-10-17', '2026-10-17', '2026-10-16', '2026-10-17']);
  });

  it('propaga el error de DB al caller (no lo traga en silencio)', async () => {
    // progress.ts lo atrapa y sigue a propósito: el streak es un extra y la
    // tarea ya quedó registrada. Pero el error tiene que LLEGAR hasta ahí.
    execute.mockReset();
    execute.mockResolvedValueOnce([[], []]);
    execute.mockRejectedValueOnce(new Error('DB caída'));
    await expect(bumpStreakOnTaskComplete(2)).rejects.toThrow('DB caída');
  });
});
