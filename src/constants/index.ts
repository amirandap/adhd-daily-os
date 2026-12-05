/**
 * Application Constants
 * Single source of truth for magic numbers and strings
 */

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
// TYPE EXPORTS
// ============================================

export type CategoryId = typeof CATEGORY_IDS[keyof typeof CATEGORY_IDS];
