/**
 * iconHelpers.ts
 * Utilidades para normalizar y validar iconos en toda la aplicación
 */

// Mapeo de categorías/tipos a iconos predeterminados
export const DEFAULT_ICONS: Record<string, string> = {
  // Categorías de tareas
  higiene: '🧼',
  orden: '🧹',
  responsabilidad: '📚',
  creatividad: '🎨',
  ejercicio: '🏃‍♂️',
  extra: '⭐',
  
  // Tipos de recompensas
  recompensa: '🎁',
  Actividad: '🎯',
  Juego: '🎮',
  Privilegio: '👑',
  Experiencia: '🌟',
  'Gran premio': '🏆',
  
  // Valores por defecto
  task_default: '📋',
  reward_default: '🎁',
  default: '❓'
};

/**
 * Normaliza un emoji/icono para garantizar que sea válido
 * @param icon El icono a normalizar
 * @param category La categoría o tipo para determinar el icono por defecto
 * @param entityType El tipo de entidad ('task', 'reward')
 * @returns Un emoji válido garantizado
 */
export function normalizeIcon(
  icon?: string, 
  category?: string, 
  entityType: 'task' | 'reward' = 'task'
): string {
  // Si el icono ya es válido, devolverlo tal cual
  if (icon && icon.trim() !== '') {
    return icon;
  }
  
  // Si tenemos categoría, buscar un icono predeterminado
  if (category && DEFAULT_ICONS[category]) {
    return DEFAULT_ICONS[category];
  }
  
  // Si no, devolver un valor predeterminado según el tipo de entidad
  switch (entityType) {
    case 'task':
      return DEFAULT_ICONS.task_default;
    case 'reward':
      return DEFAULT_ICONS.reward_default;
    default:
      return DEFAULT_ICONS.default;
  }
}

/**
 * Verifica si un valor es un emoji válido
 * @param value El valor a verificar
 * @returns true si es un emoji único, false en caso contrario
 */
export function isValidEmoji(value?: string): boolean {
  if (!value || value.trim() === '') return false;
  
  // Patrón para verificar si es un emoji único
  const emojiPattern = /^\p{Emoji}$/u;
  
  return emojiPattern.test(value.trim());
}

/**
 * Legacy cinema rewards shared the 🎬 placeholder. Distinguish them even when
 * the DB icon migration has not run yet. A parent's custom icon always wins.
 */
export function getRewardDisplayIcon(reward: { id: string; emoji?: string | null }): string {
  const icon = reward.emoji?.trim();
  if (!icon || icon === '🎬') {
    if (reward.id === 'ir-cine') return '/icons/movie-theater.svg';
    if (reward.id === 'ver-pelicula') return '/icons/movie-at-home.svg';
  }
  return icon || DEFAULT_ICONS.reward_default;
}
