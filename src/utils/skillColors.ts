// Sistema de colores por categoría de habilidades para niños con ADHD
// Objetivo: jerarquía visual clara sin esfuerzo ejecutivo

type SkillCategory = 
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

// Función para normalizar skills de la base de datos a categorías
export const normalizeSkill = (skill: string): SkillCategory => {
  if (skill === 'Rutina matutina' || skill === 'Rutina') return 'Rutina';
  if (skill === 'Autonomía' || skill === 'Autocuidado' || skill === 'Planificación') return 'Autonomía';
  if (skill === 'Autorregulación' || skill === 'Transición sin crisis') return 'Autorregulación';
  if (skill === 'Habilidad social' || skill === 'Comunicación adaptativa' || skill === 'Conducta prosocial') return 'Habilidad social';
  return 'Rutina'; // fallback
};
