/**
 * Date Utilities - UTC-based date handling
 * 
 * All dates in the system are stored and processed in UTC.
 * The frontend is responsible for converting UTC to local time for display only.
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
 * Convert UTC timestamp to LOCAL date string (YYYY-MM-DD)
 * This is used to determine which local day a UTC timestamp belongs to
 * @param utcIsoString - UTC ISO 8601 timestamp
 * @returns Local date string in YYYY-MM-DD format
 */
export function utcToLocalDate(utcIsoString: string): string {
  const date = new Date(utcIsoString);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Convert any date to UTC YYYY-MM-DD string
 * @param date - Date object or ISO string
 * @returns UTC date string in YYYY-MM-DD format
 */
export function toUTCDateString(date: Date | string): string {
  const d = typeof date === 'string' ? new Date(date) : date;
  const year = d.getUTCFullYear();
  const month = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Check if two dates are the same day in UTC
 * @param date1 - First date (Date object or ISO string)
 * @param date2 - Second date (Date object or ISO string)
 * @returns True if both dates are the same UTC day
 */
export function isSameDayUTC(date1: Date | string, date2: Date | string): boolean {
  return toUTCDateString(date1) === toUTCDateString(date2);
}

/**
 * Check if a timestamp is today in UTC
 * @param timestamp - ISO timestamp or Date object
 * @returns True if timestamp is today in UTC
 */
export function isTodayUTC(timestamp: Date | string): boolean {
  return toUTCDateString(timestamp) === getTodayUTC();
}

/**
 * Extract UTC date from ISO timestamp
 * @param isoString - ISO 8601 timestamp
 * @returns UTC date string in YYYY-MM-DD format
 */
export function extractUTCDate(isoString: string): string {
  return isoString.split('T')[0];
}
