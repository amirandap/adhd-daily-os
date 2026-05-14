/**
 * Mappers Utilities
 * Funciones para conversión automática entre snake_case (MySQL) y camelCase (TypeScript)
 * 
 * Esto elimina la necesidad de interfaces duplicadas y mapeo manual.
 */

// Type for any record-like object
type RecordLike = Record<string, unknown>;

/**
 * Convierte una cadena de snake_case a camelCase
 * Ejemplo: 'task_type_id' → 'taskTypeId'
 */
const snakeToCamel = (str: string): string => {
  return str.replace(/_([a-z])/g, (_, letter) => letter.toUpperCase());
};

/**
 * Convierte una cadena de camelCase a snake_case
 * Ejemplo: 'taskTypeId' → 'task_type_id'
 */
const camelToSnake = (str: string): string => {
  return str.replace(/[A-Z]/g, letter => `_${letter.toLowerCase()}`);
};

/**
 * Convierte un objeto con claves en snake_case a camelCase
 * Maneja objetos anidados y arrays recursivamente
 * 
 * @example
 * ```ts
 * const dbRecord = { task_type_id: '123', start_time: '10:00' };
 * const task = toCamelCase<Task>(dbRecord);
 * // { taskTypeId: '123', startTime: '10:00' }
 * ```
 */
export function toCamelCase<T = RecordLike>(obj: unknown): T {
  if (obj === null || obj === undefined) {
    return obj as T;
  }

  // Manejar arrays
  if (Array.isArray(obj)) {
    return obj.map(item => toCamelCase(item)) as T;
  }

  // Manejar objetos primitivos
  if (typeof obj !== 'object') {
    return obj as T;
  }

  // Manejar Date objects
  if (obj instanceof Date) {
    return obj as T;
  }

  // Convertir claves del objeto
  const result: RecordLike = {};
  
  for (const key in obj) {
    if (Object.prototype.hasOwnProperty.call(obj, key)) {
      const camelKey = snakeToCamel(key);
      const value = (obj as RecordLike)[key];
      
      // Recursivamente convertir valores de objetos
      result[camelKey] = (value !== null && typeof value === 'object' && !(value instanceof Date))
        ? toCamelCase(value)
        : value;
    }
  }

  return result as T;
}

/**
 * Convierte un objeto con claves en camelCase a snake_case
 * Útil para preparar datos para queries SQL
 * 
 * @example
 * ```ts
 * const task = { taskTypeId: '123', startTime: '10:00' };
 * const dbRecord = toSnakeCase(task);
 * // { task_type_id: '123', start_time: '10:00' }
 * ```
 */
export function toSnakeCase<T = RecordLike>(obj: unknown): T {
  if (obj === null || obj === undefined) {
    return obj as T;
  }

  // Manejar arrays
  if (Array.isArray(obj)) {
    return obj.map(item => toSnakeCase(item)) as T;
  }

  // Manejar objetos primitivos
  if (typeof obj !== 'object') {
    return obj as T;
  }

  // Manejar Date objects
  if (obj instanceof Date) {
    return obj as T;
  }

  // Convertir claves del objeto
  const result: RecordLike = {};
  
  for (const key in obj) {
    if (Object.prototype.hasOwnProperty.call(obj, key)) {
      const snakeKey = camelToSnake(key);
      const value = (obj as RecordLike)[key];
      
      // Recursivamente convertir valores de objetos
      result[snakeKey] = (value !== null && typeof value === 'object' && !(value instanceof Date))
        ? toSnakeCase(value)
        : value;
    }
  }

  return result as T;
}

/**
 * Convierte múltiples registros de DB (snake_case) a formato API (camelCase)
 * Optimizado para procesar arrays grandes de resultados
 * 
 * @example
 * ```ts
 * const dbRecords = await query('SELECT * FROM tasks');
 * const tasks = batchToCamelCase<Task>(dbRecords);
 * ```
 */
export function batchToCamelCase<T = RecordLike>(items: unknown[]): T[] {
  return items.map(item => toCamelCase<T>(item));
}

/**
 * Convierte múltiples objetos API (camelCase) a formato DB (snake_case)
 * 
 * @example
 * ```ts
 * const tasks = [{ taskTypeId: '1' }, { taskTypeId: '2' }];
 * const dbRecords = batchToSnakeCase(tasks);
 * ```
 */
export function batchToSnakeCase<T = RecordLike>(items: unknown[]): T[] {
  return items.map(item => toSnakeCase<T>(item));
}

/**
 * Mapea fields de un record de base de datos a un objeto tipado
 * Compatible con la estructura actual de { id, fields }
 * 
 * @example
 * ```ts
 * const record = { id: 'rec123', fields: { task_type_id: 'x', start_time: '10:00' } };
 * const task = mapFields<Task>(record);
 * // { id: 'rec123', taskTypeId: 'x', startTime: '10:00' }
 * ```
 */
export function mapFields<T = RecordLike>(record: { id: string; fields: RecordLike }): T {
  const mappedFields = toCamelCase(record.fields);
  return {
    id: record.id,
    ...mappedFields
  } as T;
}

/**
 * Mapea múltiples records con fields
 */
export function batchMapFields<T = RecordLike>(records: Array<{ id: string; fields: RecordLike }>): T[] {
  return records.map(record => mapFields<T>(record));
}
