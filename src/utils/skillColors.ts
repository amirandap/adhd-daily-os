// Sistema de colores por categoría de habilidades para niños con ADHD
// Objetivo: jerarquía visual clara sin esfuerzo ejecutivo

export type SkillCategory = 
  | 'Rutina matutina' 
  | 'Rutina' 
  | 'Autonomía' 
  | 'Autorregulación' 
  | 'Autocuidado' 
  | 'Planificación' 
  | 'Transición sin crisis' 
  | 'Habilidad social'
  | 'Comunicación adaptativa'
  | 'Conducta prosocial';

// Esquema de colores basado en las recomendaciones:
// 💙 Azul para Rutina, 💚 Verde para Autonomía, 💜 Morado para Autorregulación, 💛 Amarillo para Habilidad social

export interface SkillColorScheme {
  bg: string;           // Fondo de la tarjeta
  bgCompleted: string;  // Fondo cuando está completada (verde alto contraste)
  border: string;       // Borde de la tarjeta
  text: string;         // Texto principal
  textSecondary: string; // Texto secundario (skill badge)
  badge: string;        // Badge de la categoría
  badgeText: string;    // Texto del badge
  emoji: string;        // Emoji representativo
}

// Función para normalizar skills de la base de datos a categorías
export const normalizeSkill = (skill: string): SkillCategory => {
  if (skill === 'Rutina matutina' || skill === 'Rutina') return 'Rutina';
  if (skill === 'Autonomía' || skill === 'Autocuidado' || skill === 'Planificación') return 'Autonomía';
  if (skill === 'Autorregulación' || skill === 'Transición sin crisis') return 'Autorregulación';
  if (skill === 'Habilidad social' || skill === 'Comunicación adaptativa' || skill === 'Conducta prosocial') return 'Habilidad social';
  return 'Rutina'; // fallback
};

export const getSkillColors = (skill: SkillCategory, completed: boolean = false): SkillColorScheme => {
  const category = normalizeSkill(skill);
  
  // Estado completado: siempre verde con alto contraste
  if (completed) {
    return {
      bg: 'bg-green-100',
      bgCompleted: 'bg-green-500',
      border: 'border-green-400',
      text: 'text-green-800',
      textSecondary: 'text-green-700',
      badge: 'bg-green-200',
      badgeText: 'text-green-800',
      emoji: '✅'
    };
  }

  // Estados pendientes por categoría
  switch (category) {
    case 'Rutina':
      return {
        bg: 'bg-blue-50',
        bgCompleted: 'bg-green-500',
        border: 'border-blue-200',
        text: 'text-blue-900',
        textSecondary: 'text-blue-700',
        badge: 'bg-blue-100',
        badgeText: 'text-blue-800',
        emoji: '💙'
      };
      
    case 'Autonomía':
      return {
        bg: 'bg-emerald-50',
        bgCompleted: 'bg-green-500',
        border: 'border-emerald-200',
        text: 'text-emerald-900',
        textSecondary: 'text-emerald-700',
        badge: 'bg-emerald-100',
        badgeText: 'text-emerald-800',
        emoji: '💚'
      };
      
    case 'Autorregulación':
      return {
        bg: 'bg-purple-50',
        bgCompleted: 'bg-green-500',
        border: 'border-purple-200',
        text: 'text-purple-900',
        textSecondary: 'text-purple-700',
        badge: 'bg-purple-100',
        badgeText: 'text-purple-800',
        emoji: '💜'
      };
      
    case 'Habilidad social':
      return {
        bg: 'bg-yellow-50',
        bgCompleted: 'bg-green-500',
        border: 'border-yellow-200',
        text: 'text-yellow-900',
        textSecondary: 'text-yellow-800',
        badge: 'bg-yellow-100',
        badgeText: 'text-yellow-800',
        emoji: '💛'
      };
      
    default:
      return {
        bg: 'bg-gray-50',
        bgCompleted: 'bg-green-500',
        border: 'border-gray-200',
        text: 'text-gray-900',
        textSecondary: 'text-gray-700',
        badge: 'bg-gray-100',
        badgeText: 'text-gray-800',
        emoji: '⚪'
      };
  }
};

// Función auxiliar para obtener el estilo de una tarjeta de tarea
export const getTaskCardStyle = (skill: SkillCategory, completed: boolean, available: boolean = true): string => {
  const colors = getSkillColors(skill, completed);
  
  if (!available && !completed) {
    return `${colors.bg} ${colors.border} opacity-50 cursor-not-allowed border-2`;
  }
  
  if (completed) {
    return `${colors.bgCompleted} border-green-400 border-2 text-white`;
  }
  
  return `${colors.bg} ${colors.border} border-2 hover:shadow-md transition-all cursor-pointer`;
};

// Función para obtener estilos del badge de skill
export const getSkillBadgeStyle = (skill: SkillCategory): string => {
  const colors = getSkillColors(skill, false);
  return `${colors.badge} ${colors.badgeText} px-2 py-1 rounded-full text-xs font-medium`;
};

// Función para obtener color del texto de la tarea
export const getTaskTextStyle = (skill: SkillCategory, completed: boolean): string => {
  if (completed) {
    return 'text-white font-bold';
  }
  
  const colors = getSkillColors(skill, false);
  return colors.text;
};

// Función para obtener emoji de categoría
export const getCategoryEmoji = (skill: SkillCategory): string => {
  const colors = getSkillColors(skill, false);
  return colors.emoji;
};