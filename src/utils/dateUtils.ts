/**
 * Date Utilities - Frontend
 * 
 * All dates from the backend are in UTC.
 * These utilities convert UTC to local browser time ONLY for display purposes.
 * All date logic and comparisons should remain in UTC.
 */

/**
 * Get current date in LOCAL timezone as YYYY-MM-DD string
 * This should be used for filtering tasks/progress by "today"
 * @returns Local date string in YYYY-MM-DD format
 */
export function getTodayLocal(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Get current date in UTC as YYYY-MM-DD string
 * @returns UTC date string in YYYY-MM-DD format
 */
export function getTodayUTC(): string {
  const now = new Date();
  const year = now.getUTCFullYear();
  const month = String(now.getUTCMonth() + 1).padStart(2, '0');
  const day = String(now.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Get current timestamp in UTC as ISO string
 * @returns ISO 8601 timestamp in UTC
 */
export function getNowUTC(): string {
  return new Date().toISOString();
}

/**
 * Extract UTC date from ISO timestamp
 * USE FOR LOGIC AND COMPARISONS (not display)
 * @param isoString - ISO 8601 timestamp
 * @returns UTC date string in YYYY-MM-DD format
 */
export function extractUTCDate(isoString: string): string {
  return isoString.split('T')[0];
}

/**
 * Check if a UTC timestamp is today in UTC
 * USE FOR LOGIC (not display)
 * @param utcIsoString - UTC ISO 8601 timestamp
 * @returns True if timestamp is today in UTC
 */
export function isTodayUTC(utcIsoString: string): boolean {
  return extractUTCDate(utcIsoString) === getTodayUTC();
}
