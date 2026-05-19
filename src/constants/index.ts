/**
 * Application Constants
 * Single source of truth for magic numbers and strings
 */

// ============================================
// TIMING CONSTANTS
// ============================================

export const TIMING = {
  // Task completion delays
  TASK_COMPLETE_DELAY: 500,
  TASK_ANIMATION_DURATION: 300,
  
  // Long press detection
  LONG_PRESS_DURATION: 1000,
  
  // Polling intervals
  STATS_POLL_INTERVAL: 60000, // 1 minute
  TASK_REFRESH_INTERVAL: 30000, // 30 seconds
  
  // Debounce timers
  SEARCH_DEBOUNCE: 300,
  RESIZE_DEBOUNCE: 150,
  
  // Animation durations
  MODAL_ANIMATION: 200,
  TOAST_DURATION: 3000,
  CELEBRATION_DURATION: 2000,
} as const;

// ============================================
// CATEGORY IDS (MySQL)
// ============================================

export const CATEGORY_IDS = {
  // Time slot categories
  PREMIOS: 'premios',
  CEREBRO_ENFOCADO: 'cerebro-enfocado',
  CUERPO_EN_MARCHA: 'cuerpo-en-marcha',
  CORAZON_TRANQUILO: 'corazon-tranquilo',
  MANOS_QUE_PIENSAN: 'manos-que-piensan',
  MODO_SUENO: 'modo-sueno',
  SOY_RESPONSABLE: 'soy-responsable',
  MERIENDA: 'merienda',
  
  // Task type categories
  RUTINAS: 'rutinas',
  INCENTIVOS: 'incentivos',
  
  // Skill categories
  HIGIENE: 'higiene',
  ORDEN: 'orden',
  RESPONSABILIDAD: 'responsabilidad',
  CREATIVIDAD: 'creatividad',
  EJERCICIO: 'ejercicio',
  AUTONOMIA: 'autonomia',
  AUTORREGULACION: 'autorregulacion',
  
  // Reward type categories
  ACTIVIDAD: 'actividad',
  JUEGO: 'juego',
  PRIVILEGIO: 'privilegio',
  EXPERIENCIA: 'experiencia',
  GRAN_PREMIO: 'gran-premio',
  WEEKLY_REWARDS: 'weekly-rewards',
  ACTIVIDAD_FISICA: 'actividad-fisica',
  ACTIVIDAD_CREATIVA: 'actividad-creativa',
  DIGITAL: 'digital',
  ACADEMICO: 'academico',
  BIENESTAR: 'bienestar',
} as const;

// ============================================
// STORAGE KEYS
// ============================================

export const STORAGE_KEYS = {
  USER_STATS: 'chichirutinas_user_stats',
  LAST_TASK_DATE: 'chichirutinas_last_task_date',
  THEME_PREFERENCE: 'chichirutinas_theme',
  SOUND_ENABLED: 'chichirutinas_sound_enabled',
} as const;

// ============================================
// TYPE EXPORTS
// ============================================

export type TimingKey = keyof typeof TIMING;
export type CategoryId = typeof CATEGORY_IDS[keyof typeof CATEGORY_IDS];
export type StorageKey = typeof STORAGE_KEYS[keyof typeof STORAGE_KEYS];
