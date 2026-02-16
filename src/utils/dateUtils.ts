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
 * Convert UTC ISO string to local date string (YYYY-MM-DD)
 * USE ONLY FOR DISPLAY PURPOSES
 * @param utcIsoString - UTC ISO 8601 timestamp
 * @returns Local date string in YYYY-MM-DD format
 */
export function utcToLocalDateString(utcIsoString: string): string {
  const date = new Date(utcIsoString);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Convert UTC ISO string to local time string (HH:MM)
 * USE ONLY FOR DISPLAY PURPOSES
 * @param utcIsoString - UTC ISO 8601 timestamp
 * @returns Local time string in HH:MM format (24h)
 */
export function utcToLocalTimeString(utcIsoString: string): string {
  const date = new Date(utcIsoString);
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${hours}:${minutes}`;
}

/**
 * Convert UTC ISO string to local datetime string
 * USE ONLY FOR DISPLAY PURPOSES
 * @param utcIsoString - UTC ISO 8601 timestamp
 * @returns Local datetime string (e.g., "2025-10-12 14:30")
 */
export function utcToLocalDateTimeString(utcIsoString: string): string {
  const date = utcToLocalDateString(utcIsoString);
  const time = utcToLocalTimeString(utcIsoString);
  return `${date} ${time}`;
}

/**
 * Format UTC ISO string for friendly display in local time
 * USE ONLY FOR DISPLAY PURPOSES
 * @param utcIsoString - UTC ISO 8601 timestamp
 * @param options - Intl.DateTimeFormat options (uses browser's locale)
 * @returns Formatted string in local time
 */
export function formatUTCForDisplay(
  utcIsoString: string,
  options?: Intl.DateTimeFormatOptions
): string {
  const date = new Date(utcIsoString);
  const defaultOptions: Intl.DateTimeFormatOptions = {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    ...options
  };
  return date.toLocaleString(undefined, defaultOptions);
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

/**
 * Format date for TaskProvider (always UTC)
 * USE FOR SENDING TO BACKEND
 * @param date - Date object (will be converted to UTC)
 * @returns UTC date string in YYYY-MM-DD format
 */
export function formatDateForBackend(date: Date = new Date()): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}
