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

export interface Task extends Record<string, unknown> {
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
  displayOrder?: number; // Orden manual del usuario (reemplaza order)
  order?: number; // Deprecated: usar displayOrder
  daysOfWeek?: string;
  /** Categoría de incentivo (categories.type='time_slot', applicable_to tasks/both). */
  timeSlotId?: string | null;
  active?: boolean;
  // Dynamic pricing (ver docs/DYNAMIC_PRICING.md)
  baseCoins?: number;
  priceTrend?: 'up' | 'down' | 'stable';
  lastPriceChange?: string;
}

// ============================================
// REWARDS - Con nueva estructura normalizada
// ============================================

export interface Reward extends Record<string, unknown> {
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

  // Dynamic pricing (ver docs/DYNAMIC_PRICING.md)
  baseCost?: number;
  priceTrend?: 'up' | 'down' | 'stable';
  lastPriceChange?: string;

  // Redeem limits (NULL = unlimited)
  dailyRedeemLimit?: number | null;
  weeklyRedeemLimit?: number | null;
  globalRedeemLimit?: number | null;

  // Ventanas horarias de canje (NULL = sin restricción). Ver utils/rewardWindows.ts
  unlockWindows?: { days?: number[]; from?: string; until?: string }[] | null;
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
// DEPRECATED: Use mappers instead
// Las interfaces *DbRecord ya no son necesarias.
// Usar toCamelCase/toSnakeCase de utils/mappers.ts
// ============================================