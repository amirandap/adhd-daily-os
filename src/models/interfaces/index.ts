/**
 * Interfaces principales para modelos de datos
 * Single source of truth for all type definitions
 */

// ============================================
// CATEGORIES
// ============================================

export type CategoryType = 'skill' | 'task_type' | 'reward_type' | 'time_slot';
export type CategoryApplicableTo = 'tasks' | 'rewards' | 'both';

// Modelo de categoría unificada (base)
export interface Category {
  id: string;
  name: string;
  emoji: string;
  type?: CategoryType;
  applicableTo?: CategoryApplicableTo;
  description?: string;
  orderIndex?: number;
  metadata?: Record<string, unknown>;
  createdAt?: string;
  updatedAt?: string;
}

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
  skillId?: string; // FK a categories (type='skill')
  taskTypeId?: string; // FK a categories (type='task_type')
  coins: number;
  emoji: string;
  startTime?: string;
  endTime?: string;
  bonusTime?: number;
  completed?: boolean;
  /** Decisión del backend: false cuando el evento recurrente asociado no existe hoy. */
  applicableToday?: boolean;
  order?: number;
  displayOrder?: number;
  daysOfWeek?: string;
  /** Categoría de incentivo (categorías time_slot para tareas); solo aplica a tareas de incentivo. */
  timeSlotId?: string | null;
  active?: boolean;
  // Dynamic pricing (ver docs/DYNAMIC_PRICING.md)
  baseCoins?: number;
  priceTrend?: 'up' | 'down' | 'stable';
  lastPriceChange?: string;
}

export interface RewardPrerequisiteStatus {
  rewardId: string;
  eligible: boolean;
  requirements: Array<{
    taskId: string;
    taskName: string;
    daysOfWeek: string;
    appliesToday: boolean;
    completedToday: boolean;
  }>;
  missing: Array<{
    taskId: string;
    taskName: string;
    daysOfWeek: string;
    appliesToday: boolean;
    completedToday: boolean;
  }>;
}

// Modelo de recompensa
export interface Reward {
  id: string;
  prerequisiteStatus?: RewardPrerequisiteStatus | null;
  name: string;
  rewardTypeId?: string; // FK a categories (type='reward_type')
  timeSlotId?: string; // FK a categories (type='time_slot')
  timeSlotMetadata?: string; // JSON string con startHour y endHour
  cost: number;
  emoji: string;
  description?: string;
  order?: number;
  homeAssistantAction?: Record<string, unknown>;
  // Dynamic pricing (ver docs/DYNAMIC_PRICING.md)
  baseCost?: number;
  priceTrend?: 'up' | 'down' | 'stable';
  lastPriceChange?: string;
  // Redeem limits (NULL = unlimited)
  dailyRedeemLimit?: number | null;
  weeklyRedeemLimit?: number | null;
  globalRedeemLimit?: number | null;
  // Ventanas horarias de canje (null/[] = sin restricción)
  unlockWindows?: UnlockWindow[] | null;
}

// Regla de ventana horaria: días 1=Lun … 7=Dom; from inclusivo, until exclusivo ("HH:MM")
export interface UnlockWindow {
  days?: number[];
  from?: string;
  until?: string;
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
}

/**
 * Respuesta de POST /api/progress/complete.
 *
 * Incluye el bonus por constancia para que la celebración pueda decir POR QUÉ
 * se ganó el extra, en vez de mostrar un número mayor sin explicación.
 */
export interface CompleteTaskResponse extends ApiResponse<ProgressRecord> {
  consistencyBonus: number;
  consistencyLabel: string | null;
}

// Un día de la ventana móvil de constancia
export interface ConsistencyDay {
  date: string;       // YYYY-MM-DD
  scheduled: boolean; // ¿la tarea tocaba ese día?
  completed: boolean;
}

/**
 * Constancia de una tarea en la ventana móvil (GET /api/tasks/consistency).
 *
 * Reemplaza a la racha consecutiva: fallar un día baja el ratio en vez de
 * resetear el progreso a cero, y la tira de días deja ver el estado completo
 * sin tener que recordarlo.
 */
export interface TaskConsistency {
  taskId: string;
  name: string;
  emoji: string;
  days: ConsistencyDay[];
  completedDays: number;
  scheduledDays: number;
  ratio: number;        // 0–1
  bonusCoins: number;   // lo que paga hoy este ritmo
  needsAttention: boolean;
}

// Estadísticas del usuario (fuente de verdad: GET /api/stats → SUM activity_log)
export interface UserStats {
  totalCoins: number;    // Net balance = SUM(coins_change)
  availableCoins: number; // Alias de totalCoins (mismo valor del backend)
  tasksCompleted: number;
  currentStreak?: number;
}

// Modelo de castigo (punishment)
export interface Punishment {
  id: string;
  name: string;
  emoji: string;
  cost: number;
  description?: string;
  active?: boolean;
  displayOrder?: number;
  childId?: number;
  createdAt?: string;
  updatedAt?: string;
}

// Auth / login
export interface AuthUser {
  id: number;
  name: string;
  role: 'child' | 'parent';
  avatarEmoji: string;
  /** Uploaded photo path (e.g. /api/uploads/avatars/x.jpg). Falls back to avatarEmoji. */
  avatarUrl?: string | null;
  childId: number | null;
}

export interface LoginResponse {
  token: string;
  user: AuthUser;
}

// Registro de incidentes — behavioral incident log
export interface IncidentReport {
  fecha: string;
  horaInicio: string;
  duracion: number | null;
  lugar: string;
  personasPresentes: string[];
  actividadAntes: string;
  disparador: string;
  descripcionComportamiento: string;
  emocionesObservadas: string[];
  intensidad: number | null;
  pudoComunicar: string;
  comunicacionDetalle: string;
  estrategiasUsadas: string[];
  eficaciaEstrategia: string;
  intervencionDisciplinaria: string;
  consecuenciaInmediata: string;
  lesionDano: string;
  descripcionLesion: string;
  testigosExternos: string;
  factorFisico: string[];
  notasAdicionales: string;
  accionesSeguimiento: string[];
  detalleAccion: string;
  responsable: string;
}

// Evento de timeline
export interface TimelineEvent {
  id: number;
  type: 'task_complete' | 'task_uncomplete' | 'reward_redemption' | 'punishment_apply';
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
  taskName: string;
  coins: number;
  difficultyFeedback?: DifficultyFeedback;
}

// DTO para redimir recompensa
// DTO para actualización parcial de tarea (PATCH /api/tasks/:id).
// Usa la forma de escritura del backend (`skill`, `categoryId`), distinta del
// modelo de lectura `Task` (`skillId`, `taskTypeId`).
export interface TaskPatchDTO {
  name?: string;
  description?: string;
  skill?: string;
  coins?: number;
  emoji?: string;
  categoryId?: string;
  startTime?: string;
  endTime?: string;
  bonusTime?: number;
  /** Días ISO en que ocurre la tarea: '1,3,4' (1=lunes … 7=domingo). */
  daysOfWeek?: string;
  /** Categoría de incentivo; null la quita. */
  timeSlotId?: string | null;
}

// DTO para redimir recompensa
export interface RedeemRewardDTO {
  rewardId: string;
}

// Respuesta genérica de la API
export interface ApiResponse<T> {
  data?: T;
  message?: string;
  error?: string;
  coinsSpent?: number;
  coinsRemaining?: number;
  tasksCompleted?: number;
  currentStreak?: number;
  homeAssistant?: {
    executed: boolean;
    /** Se cobraron las monedas pero la acción no se ejecutó: alguien debe activarla a mano. */
    requiresManualActivation: boolean;
  };
  /** Oferta de deshacer la compra (null si el premio no se puede deshacer). */
  undo?: { redemptionId: number; windowSeconds: number } | null;
  /** @deprecated Reemplazados por `homeAssistant`. */
  homeAssistantActionExecuted?: boolean;
  /** @deprecated Reemplazados por `homeAssistant`. */
  homeAssistantDeferredToBrowser?: boolean;
}

// ============================================
// FORM INTERFACES (for creating/editing)
// ============================================

// Interface for creating new tasks
export interface NewTask {
  id?: string;
  name: string;
  description?: string;
  skillId?: string;
  taskTypeId: string;
  coins: number;
  emoji: string;
  startTime?: string;
  endTime?: string;
  bonusTime?: number;
  displayOrder?: number;
}

// Datos del formulario de creación de tareas (CreateTaskModal / PapaView / TasksAdminSection)
export interface NewTaskForm {
  id: string;
  name: string;
  description: string;
  skill: string;
  coins: number;
  emoji: string;
  startTime: string;
  endTime: string;
  bonusTime: number;
  categoryId?: string;
}

// Interface for creating new rewards
export interface NewReward {
  id?: string;
  name: string;
  rewardTypeId?: string;
  timeSlotId?: string;
  categoryId?: string;
  cost: number;
  emoji: string;
  description?: string;
}

// ============================================
// DAILY ROULETTE
// ============================================

/**
 * Estado de la ruleta diaria de tareas incentivo.
 * - `taskId`: tarea elegida hoy (null si todavía no se giró)
 * - `date`: YYYY-MM-DD del día al que pertenece la entrada
 * - `spunAt`: ISO timestamp del giro (null si no se giró)
 * - `completedAt`: ISO timestamp cuando se reclamó el bonus 3×
 * - `multiplier`: multiplicador de monedas (3 por defecto)
 */
export interface RouletteState {
  taskId: string | null;
  date: string;
  spunAt: string | null;
  completedAt: string | null;
  multiplier: number;
}

// ============================================
// DYNAMIC PRICING (ver docs/DYNAMIC_PRICING.md)
// ============================================

export type PriceChangeReason =
  | 'low_completion'
  | 'high_completion'
  | 'difficult_feedback'
  | 'easy_feedback'
  | 'high_redemption'
  | 'low_redemption'
  | 'idle_boost'
  | 'cooldown_to_base'
  | 'combined'
  | 'no_change';

export interface PriceHistoryEntry {
  id: string;
  taskId: string;
  childId: number;
  oldCoins: number;
  newCoins: number;
  reason: PriceChangeReason;
  completionRate7d: number | null;
  avgDifficulty: number | null;
  delta: number | null;
  appliedAt: string;
  // Extra fields when fetched from /api/tasks/price-history
  taskName?: string;
  taskEmoji?: string;
}

export interface RewardPriceHistoryEntry {
  id: string;
  rewardId: string;
  childId: number;
  oldCost: number;
  newCost: number;
  reason: PriceChangeReason;
  redemptionRate7d: number | null;
  delta: number | null;
  appliedAt: string;
  rewardName?: string;
  rewardEmoji?: string;
}

export interface PricingConfigDTO {
  id?: string;
  childId: number;
  enabled: boolean;
  rewardsEnabled: boolean;
  lookbackDays: number;
  weightCompletion: number;
  weightDifficulty: number;
  weightRedemption: number;
  completionThresholdLow: number;
  completionThresholdHigh: number;
  rewardThresholdLow: number;
  rewardThresholdHigh: number;
  minMultiplier: number;
  maxMultiplier: number;
  maxDailyChange: number;
  cooldownDays: number;
  cooldownStrength: number;
  idleBoostAfterDays: number;
  idleBoostStrength: number;
  cronExpression: string;
  cronTimezone: string;
}
