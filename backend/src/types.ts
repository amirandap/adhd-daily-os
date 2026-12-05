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
