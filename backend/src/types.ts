// ============================================
// CATEGORIES - Nueva tabla unificada
// ============================================

export type CategoryType = 'skill' | 'task_type' | 'reward_type' | 'time_slot';
export type CategoryApplicableTo = 'tasks' | 'rewards' | 'both';

export interface Category {
  id: string;
  name: string;
  emoji: string;
  type: CategoryType;
  applicableTo: CategoryApplicableTo;
  orderIndex?: number;
  metadata?: Record<string, unknown>; // JSON flexible (ej: startHour, endHour para time_slots)
  createdAt?: string;
  updatedAt?: string;
}

// ============================================
// LEGACY INTERFACES - Mantener por compatibilidad
// ============================================

// DEPRECATED: Usar Category con type='task_type'
export interface TaskCategory {
  id: string;
  name: string;
  emoji: string;
  description: string;
  orderIndex?: number;
  createdAt?: string;
  updatedAt?: string;
}

// DEPRECATED: Usar Category con type='time_slot'
export interface RewardCategory {
  id: string;
  name: string;
  emoji: string;
  orderIndex?: number;
  startHour?: string | null;
  endHour?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

// ============================================
// TASKS - Con nueva estructura normalizada
// ============================================

export interface Task {
  id: string;
  name: string;
  description: string;
  
  // Nuevo: FK a categories (type='skill')
  skillId?: string;
  // Legacy: mantener por compatibilidad temporal
  skill?: string;
  
  coins: number;
  completed: boolean;
  emoji: string;
  
  // Renombrado: category_id → task_type_id (FK a categories type='task_type')
  taskTypeId?: string;
  // Legacy: mantener por compatibilidad temporal
  categoryId?: string;
  
  startTime?: string;
  endTime?: string;
  bonusTime?: number;
  icon?: string;
  category?: string; // Legacy
  points?: number;
  order?: number;
  daysOfWeek?: string;
  active?: boolean;
}

// DEPRECATED: ExtraTask ya no se usa
// Los "extra tasks" ahora son tasks regulares con task_type_id = 'incentivos'
// Migrados exitosamente el 2025-01-13
/*
export interface ExtraTask {
  id: string;
  name: string;
  description: string;
  skill: string; // Legacy: mantener por compatibilidad
  skillId?: string; // Nuevo: FK a categories (type='skill')
  coins: number;
  emoji: string;
  icon?: string;
  points?: number;
}
*/

// ============================================
// REWARDS - Con nueva estructura normalizada
// ============================================

export interface Reward {
  id: string;
  name: string;
  
  // Nuevo: FK a categories (type='reward_type')
  rewardTypeId?: string;
  // Legacy: mantener por compatibilidad temporal
  type?: string;
  
  cost: number;
  emoji: string;
  
  // Renombrado: category_id → time_slot_id (FK a categories type='time_slot')
  timeSlotId?: string;
  // Legacy: mantener por compatibilidad temporal
  categoryId?: string;
  
  icon?: string;
  description?: string;
  category?: string; // Legacy
  order?: number;
}

// ============================================
// PROGRESS & STATS
// ============================================
export type DifficultyFeedback = 'angry' | 'neutral' | 'happy';

// Registro de progreso - nuevo formato alineado con el frontend
export interface ProgressRecord {
  taskId: string;
  completed: boolean;
  completedAt: string;
  coinsEarned: number;
  difficultyFeedback?: DifficultyFeedback;
  stats?: {
    totalCoins: number;
    tasksCompleted: number;
    availableCoins: number;
  };
}

// Formato legacy para mantener compatibilidad
export interface UserProgress {
  id: number;
  taskId: string;
  completed: boolean;
  completedAt: string;
  coinsEarned: number;
  difficultyFeedback?: DifficultyFeedback;
}

// Respuesta genérica de la API
export interface ApiResponse<T> {
  data?: T;
  message?: string;
  error?: string;
  coinsRemaining?: number;
}

export interface UserStats {
  totalCoins: number;
  tasksCompleted: number;
  currentStreak: number;
  availableCoins?: number;
  completedTasks?: number; // Campo antiguo para compatibilidad
  spentCoins?: number;
  redeemedRewards?: number;
}

export interface TaskLog {
  id: number;
  taskId: string;
  action: 'complete' | 'uncomplete';
  timestamp: string;
  coinsChange: number;
  taskName: string;
  createdAt: string;
}

export interface RewardRedemption {
  id: number;
  rewardId: string;
  rewardName: string;
  rewardEmoji: string;
  cost: number;
  timestamp: string;
  createdAt: string;
}

export interface TimelineEvent {
  id: number;
  type: 'task_complete' | 'task_uncomplete' | 'reward_redemption';
  timestamp: string;
  hour: string; // HH:MM format
  emoji: string; // Task emoji or reward emoji
  difficultyEmoji?: string; // Emoji for difficulty feedback (😊, 😐, 😡)
  category?: string; // Task skill/category (e.g., "Habilidad social", "Rutina", etc.)
  title: string;
  subtitle?: string;
  coinsChange?: number;
  difficultyFeedback?: 'angry' | 'neutral' | 'happy';
}