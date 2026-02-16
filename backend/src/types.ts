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
// CATEGORY INTERFACES - Backward compatibility
// ============================================

export interface TaskCategory {
  id: string;
  name: string;
  emoji: string;
  description: string;
  orderIndex?: number;
  createdAt?: string;
  updatedAt?: string;
}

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
  skillId?: string; // FK a categories (type='skill')
  taskTypeId?: string; // FK a categories (type='task_type')
  coins: number;
  completed: boolean;
  emoji: string;
  startTime?: string;
  endTime?: string;
  bonusTime?: number;
  order?: number;
  daysOfWeek?: string;
  active?: boolean;
}

// ============================================
// REWARDS - Con nueva estructura normalizada
// ============================================

export interface Reward {
  id: string;
  name: string;
  rewardTypeId?: string; // FK a categories (type='reward_type')
  timeSlotId?: string; // FK a categories (type='time_slot')
  cost: number;
  emoji: string;
  description?: string;
  order?: number;
  
  // Database raw field (for backwards compatibility)
  ha_action?: string; // Raw JSON string from database
  
  // Home Assistant integration (parsed)
  homeAssistantAction?: {
    type: 'increment_sensor' | 'call_service' | 'toggle_entity';
    entity_id: string;
    value?: number;  // Para increment_sensor
    service?: string; // Para call_service (ej: "light.turn_on")
    data?: Record<string, unknown>; // Datos adicionales para el servicio
  };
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

// Backward compatibility: old progress event format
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

// ============================================
// DATABASE RECORD TYPES (snake_case for MySQL)
// ============================================

// Types for database operations (matching actual column names)
export interface TaskDbRecord {
  id?: string;
  task_id: string;
  name: string;
  description?: string;
  skill_id?: string;
  task_type_id?: string;
  display_order?: number;
  coins: number;
  emoji: string;
  start_time?: string;
  end_time?: string;
  bonus_time?: number;
  created_at?: string;
  updated_at?: string;
}

export interface RewardDbRecord {
  id?: string;
  reward_id: string;
  name: string;
  reward_type_id?: string;
  time_slot_id?: string;
  cost: number;
  emoji: string;
  ha_action?: string;
  created_at?: string;
  updated_at?: string;
}