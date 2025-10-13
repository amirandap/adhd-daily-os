// Task Category type
export interface TaskCategory {
  id: string;
  name: string;
  emoji: string;
  description: string;
  orderIndex?: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface Task {
  id: string;
  name: string;
  description: string;
  skill: string;
  coins: number;
  completed: boolean;
  emoji: string;  // Campo obligatorio
  categoryId?: string; // FK a task_categories
  startTime?: string;
  endTime?: string;
  bonusTime?: number;
  icon?: string;  // Campo compatible con frontend
  category?: string; // Campo compatible con frontend
  points?: number;  // Campo compatible con frontend
  order?: number; // Orden de visualización
  daysOfWeek?: string; // Días de la semana en formato "1,2,3" (lun,mar,mié)
  active?: boolean; // Indica si la tarea está activa
}

export interface ExtraTask {
  id: string;
  name: string;
  description: string;
  skill: string;
  coins: number;
  emoji: string;  // Campo obligatorio
  icon?: string;  // Campo compatible con frontend
  points?: number; // Campo compatible con frontend
}

export interface RewardCategory {
  id: string;
  name: string;
  emoji: string;
  orderIndex?: number; // Orden de visualización
  startHour?: string | null; // Hora de inicio (formato HH:MM)
  endHour?: string | null; // Hora de fin (formato HH:MM)
  createdAt?: string;
  updatedAt?: string;
}

export interface Reward {
  id: string;
  name: string;
  type: string;
  cost: number;
  emoji: string;  // Campo obligatorio
  categoryId?: string; // FK a reward_categories
  icon?: string;  // Campo compatible con frontend
  description?: string; // Campo compatible con frontend
  category?: string; // Campo legacy - mantener compatibilidad
  order?: number; // Orden de visualización
}

// Tipo de feedback de dificultad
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