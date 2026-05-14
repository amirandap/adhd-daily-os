/* eslint-disable no-console */
/**
 * Logger Utility
 * Centralized logging with environment-aware behavior
 * 
 * Usage:
 *   Logger.debug('Message', data); // Only in development
 *   Logger.info('Message', data);  // Always logged
 *   Logger.warn('Warning', data);  // Always logged
 *   Logger.error('Error', error);  // Always logged
 */

type LogLevel = 'debug' | 'info' | 'warn' | 'error';

interface LoggerConfig {
  isDevelopment: boolean;
  enableDebug: boolean;
  prefix: string;
}

class LoggerService {
  private config: LoggerConfig;

  constructor() {
    this.config = {
      isDevelopment: import.meta.env.DEV || import.meta.env.MODE === 'development',
      enableDebug: import.meta.env.DEV || false,
      prefix: '[ChichiRutinas]',
    };
  }

  /**
   * Debug logs - only shown in development
   */
  debug(message: string, ...args: unknown[]): void {
    if (this.config.enableDebug) {
      console.log(`${this.config.prefix} [DEBUG]`, message, ...args);
    }
  }

  /**
   * Info logs - general information (only in development)
   */
  info(message: string, ...args: unknown[]): void {
    if (this.config.isDevelopment) {
      console.log(`${this.config.prefix} [INFO]`, message, ...args);
    }
  }

  /**
   * Warning logs - potential issues
   */
  warn(message: string, ...args: unknown[]): void {
    console.warn(`${this.config.prefix} [WARN]`, message, ...args);
  }

  /**
   * Error logs - critical issues
   */
  error(message: string, error?: unknown, ...args: unknown[]): void {
    console.error(`${this.config.prefix} [ERROR]`, message, error, ...args);
  }

  /**
   * Group logs together (for complex operations)
   */
  group(label: string, fn: () => void): void {
    if (this.config.enableDebug) {
      console.group(`${this.config.prefix} ${label}`);
      fn();
      console.groupEnd();
    }
  }

  /**
   * Log with custom level
   */
  log(level: LogLevel, message: string, ...args: unknown[]): void {
    switch (level) {
      case 'debug':
        this.debug(message, ...args);
        break;
      case 'info':
        this.info(message, ...args);
        break;
      case 'warn':
        this.warn(message, ...args);
        break;
      case 'error':
        this.error(message, ...args);
        break;
    }
  }
}

// Export singleton instance
export const Logger = new LoggerService();
