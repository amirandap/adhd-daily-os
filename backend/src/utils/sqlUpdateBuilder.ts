/**
 * SQL Update Builder
 *
 * Helper para construir cláusulas dinámicas `UPDATE ... SET` a partir de un
 * request body y un mapa de campos `{ camelCaseKey: snake_case_column }`.
 *
 * Reemplaza el patrón repetido en varios endpoints:
 *   if (x !== undefined) { sets.push('x = ?'); vals.push(x) }
 */

export interface UpdateSetResult {
  sets: string[];
  vals: any[];
}

/**
 * Construye `sets`/`vals` para una cláusula SQL `UPDATE ... SET` dinámica,
 * incluyendo solo los campos presentes (!== undefined) en `body`.
 *
 * @param body - request body (claves en camelCase)
 * @param fieldMap - mapa `{ camelCaseKey: snake_case_column }`
 * @returns `{ sets, vals }` — `sets` son fragmentos `"columna = ?"` listos para
 *          `sets.join(', ')`, y `vals` son los valores en el mismo orden.
 *
 * @example
 * const { sets, vals } = buildUpdateSet(req.body, {
 *   enabled: 'enabled',
 *   lookbackDays: 'lookback_days',
 * });
 * if (sets.length === 0) return res.status(400).json({ error: 'No valid fields to update' });
 * vals.push(childId);
 * await pool.execute(`UPDATE t SET ${sets.join(', ')} WHERE child_id = ?`, vals);
 */
export function buildUpdateSet(
  body: Record<string, any>,
  fieldMap: Record<string, string>
): UpdateSetResult {
  const sets: string[] = [];
  const vals: any[] = [];

  for (const [camelKey, column] of Object.entries(fieldMap)) {
    if (body[camelKey] !== undefined) {
      sets.push(`${column} = ?`);
      vals.push(body[camelKey]);
    }
  }

  return { sets, vals };
}
