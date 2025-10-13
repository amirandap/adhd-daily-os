/**
 * Interfaces principales para modelos de datos
 */

// Modelo de categoría de tarea
export interface TaskCategory {
  id: string;
  name: string;
  emoji: string;
  description: string;
  orderIndex?: number;
  createdAt?: string;
  updatedAt?: string;
}

// Modelo de tarea
export interface Task {
  id: string;
  name: string;
  description: string;
  
  // Campos normalizados (nuevos)
  skillId?: string; // FK a categories (type='skill')
  taskTypeId?: string; // FK a categories (type='task_type')
  
  // Campos legacy (mantener para compatibilidad temporal)
  skill?: string;
  categoryId?: string;
  
  coins: number;
  emoji: string;
  startTime?: string;
  endTime?: string;
  bonusTime?: number;
  completed?: boolean;
  icon?: string; // Compatibilidad con UIs antiguas
  category?: string; // Compatibilidad con UIs antiguas
  points?: number; // Compatibilidad con UIs antiguas
  order?: number; // Orden de visualización
  daysOfWeek?: string; // Días de la semana en formato "1,2,3" (lun,mar,mié)
  active?: boolean; // Indica si la tarea está activa
}

// DEPRECATED: ExtraTask ya no se usa
// Los "extra tasks" ahora son tasks regulares con taskTypeId = 'incentivos'
// Usar: tasks.filter(t => t.taskTypeId === 'incentivos')
// Migrado: 2025-01-13
/*
export interface ExtraTask {
  id: string;
  name: string;
  description: string;
  
  // Campos normalizados (nuevos)
  skillId?: string; // FK a categories (type='skill')
  taskTypeId?: string; // FK a categories (type='task_type')
  
  // Campos legacy (mantener para compatibilidad)
  skill?: string;
  
  coins: number;
  emoji: string;
  icon?: string; // Compatibilidad con UIs antiguas
  points?: number; // Compatibilidad con UIs antiguas
}
*/

// Modelo de recompensa
export interface Reward {
  id: string;
  name: string;
  
  // Campos normalizados (nuevos)
  rewardTypeId?: string; // FK a categories (type='reward_type')
  timeSlotId?: string; // FK a categories (type='time_slot')
  
  // Campos legacy (mantener para compatibilidad)
  type?: string;
  categoryId?: string;
  
  cost: number;
  emoji: string;
  icon?: string; // Compatibilidad con UIs antiguas
  description?: string;
  category?: string; // Campo legacy para compatibilidad
  order?: number; // Orden de visualización
}

// Modelo de categoría de recompensa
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

// Tipo de feedback de dificultad
export type DifficultyFeedback = 'angry' | 'neutral' | 'happy';

// Registro de progreso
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

// Estadísticas del usuario
export interface UserStats {
  totalCoins: number;
  availableCoins: number;
  tasksCompleted: number;
  completedTasks?: number; // Campo antiguo para compatibilidad
  spentCoins: number;
  redeemedRewards: number;
  currentStreak?: number;
}

// Evento de timeline
export interface TimelineEvent {
  id: number;
  type: 'task_complete' | 'task_uncomplete' | 'reward_redemption';
  timestamp: string;
  hour: string;
  emoji: string;
  title: string;
  subtitle?: string;
  coinsChange?: number;
  difficultyFeedback?: DifficultyFeedback;
}

// DTOs (Data Transfer Objects)

// DTO para completar tarea
export interface CompleteTaskDTO {
  taskId: string;
  coinsEarned: number;
  difficultyFeedback?: DifficultyFeedback;
}

// DTO para redimir recompensa
export interface RedeemRewardDTO {
  rewardId: string;
}

// DEPRECATED: AddExtraCoinsDTO ya no se usa
// Ahora usar el mismo endpoint de tasks: POST /api/progress/complete con taskId
/*
export interface AddExtraCoinsDTO {
  extraTaskId: string;
  coinsEarned: number;
}
*/

// Respuesta genérica de la API
export interface ApiResponse<T> {
  data?: T;
  message?: string;
  error?: string;
  coinsRemaining?: number;
}