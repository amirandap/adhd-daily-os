/**
 * Dynamic Pricing Service (pure logic, side-effect free)
 *
 * Calcula el nuevo valor en monedas (🪙) de:
 *   · TAREAS   (`calculateNewPrice`)        → señales: completion_rate + difficulty
 *   · REWARDS  (`calculateNewRewardPrice`)  → señal:   redemption_rate
 *
 * Ambos algoritmos comparten:
 *   · Cap por ejecución (`maxDailyChange`)
 *   · Floor/ceiling relativos a un valor de referencia (`base`)
 *   · Cooldown — cuando no hay señal y pasó suficiente tiempo desde
 *     el último cambio, el precio se "relaja" hacia el base (regresión).
 *   · Idle boost (sólo tareas) — si la tarea lleva muchos días sin
 *     completarse, el precio sube como urgencia adicional.
 *
 * Toda la I/O (consultas a `activity_log`, UPDATE de `tasks`/`rewards`,
 * INSERT en `task_price_history` / `reward_price_history`) se hace en
 * `jobs/dailyPriceAdjustment.ts`, que orquesta este servicio.
 *
 * Ver: docs/DYNAMIC_PRICING.md
 */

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

export interface PricingConfig {
  /** Ventana histórica analizada (días). Default: 7 */
  lookbackDays: number;

  /** Pesos de las señales (deberían sumar ~1.0) */
  weightCompletion: number;  // w1 (tareas)
  weightDifficulty: number;  // w2 (tareas)
  weightRedemption: number;  // w3 (rewards)

  /** Umbrales de completion_rate (tareas) */
  completionThresholdLow: number;
  completionThresholdHigh: number;

  /** Umbrales de redemption_rate (rewards): redenciones/día */
  rewardThresholdLow: number;   // < → baja precio (poco redimida)
  rewardThresholdHigh: number;  // > → sube precio (muy redimida)

  /** Límites de seguridad */
  minMultiplier: number;   // ej. 0.5 → no baja del 50% del base
  maxMultiplier: number;   // ej. 2.0 → no sube del 200% del base
  maxDailyChange: number;  // ej. 0.2 → cambio máx por ejecución (±20%)

  /** Cooldown: si no hay señal y pasó >= cooldownDays sin cambio,
   *  relajar el precio hacia base por una fracción cooldownStrength
   *  del gap relativo. Pone cooldownStrength = 0 para desactivar. */
  cooldownDays: number;
  cooldownStrength: number;

  /** Idle boost (sólo tareas): si la tarea lleva >= idleBoostAfterDays
   *  sin completarse, añade idleBoostStrength al delta como "urgencia". */
  idleBoostAfterDays: number;
  idleBoostStrength: number;
}

export const DEFAULT_CONFIG: PricingConfig = {
  lookbackDays: 7,
  weightCompletion: 0.7,
  weightDifficulty: 0.3,
  weightRedemption: 1.0,
  completionThresholdLow: 0.30,
  completionThresholdHigh: 0.80,
  rewardThresholdLow: 0.10,   // < 1 redención cada 10 días → baja
  rewardThresholdHigh: 0.50,  // > 1 redención cada 2 días  → sube
  minMultiplier: 0.5,
  maxMultiplier: 2.0,
  maxDailyChange: 0.2,
  cooldownDays: 3,
  cooldownStrength: 0.10,
  idleBoostAfterDays: 5,
  idleBoostStrength: 0.05,
};

// ─────────────────────────────────────────────────────────────
// Inputs / outputs
// ─────────────────────────────────────────────────────────────

export interface PricingInput {
  taskId: string;
  baseCoins: number;
  currentCoins: number;
  /** 0–1: días completada / días disponible en la ventana */
  completionRate7d: number;
  /** -1 (angry) … 0 (neutral) … +1 (happy) — null si no hay datos */
  avgDifficulty: number | null;
  /** Días desde la última completación (null si nunca) */
  daysSinceLastCompletion?: number | null;
  /** Días desde el último cambio de precio (para cooldown) */
  daysSinceLastPriceChange?: number | null;
}

export interface RewardPricingInput {
  rewardId: string;
  baseCost: number;
  currentCost: number;
  /** Redenciones por día en la ventana (0..N). 0.5 = 1 cada 2 días */
  redemptionRate: number;
  daysSinceLastRedemption?: number | null;
  daysSinceLastPriceChange?: number | null;
}

export interface PricingResult {
  newCoins: number;
  oldCoins: number;
  delta: number;
  reason: PriceChangeReason;
  changed: boolean;
}

export interface RewardPricingResult {
  newCost: number;
  oldCost: number;
  delta: number;
  reason: PriceChangeReason;
  changed: boolean;
}

// ─────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────

/** Clamps a value between min and max */
const clamp = (v: number, min: number, max: number): number =>
  Math.min(Math.max(v, min), max);

/**
 * Función f(r) sobre completion_rate.
 * r < low  → +1..0   (sube precio)
 * r > high → 0..-1   (baja precio)
 * resto    → 0
 */
export function completionSignal(
  r: number,
  low: number,
  high: number
): number {
  if (r < low)  return (low - r) / Math.max(low, 1e-6);
  if (r > high) return (high - r) / Math.max(1 - high, 1e-6);
  return 0;
}

/**
 * Función g(rate) sobre redemption_rate (para rewards).
 * Lógica simétrica e INVERTIDA respecto a tareas:
 *   rate > high → +1..(escalado)  (mucha redención → +precio)
 *   rate < low  → -1..0           (poca  redención → -precio)
 * Se normaliza con el high como referencia para evitar divergencia.
 */
export function redemptionSignal(
  rate: number,
  low: number,
  high: number
): number {
  if (rate > high) {
    // Escala: cada `high` extra suma +1 al signal, capado a +1
    return Math.min(1, (rate - high) / Math.max(high, 1e-6));
  }
  if (rate < low) {
    return -((low - rate) / Math.max(low, 1e-6));
  }
  return 0;
}

/**
 * Cooldown: empuja el precio hacia base si no hay señal y pasó
 * suficiente tiempo desde el último cambio. Devuelve un delta extra.
 */
function cooldownDelta(
  base: number,
  current: number,
  daysSinceLastChange: number | null | undefined,
  config: PricingConfig,
  signalMagnitude: number
): number {
  if (config.cooldownStrength <= 0) return 0;
  if (daysSinceLastChange === null || daysSinceLastChange === undefined) return 0;
  if (daysSinceLastChange < config.cooldownDays) return 0;
  // Sólo activamos cooldown cuando las señales son muy débiles (zona neutra)
  if (signalMagnitude > 0.05) return 0;
  if (current === base || current === 0) return 0;
  // Gap relativo (positivo si actual > base, negativo si actual < base)
  const gap = (base - current) / current;
  return config.cooldownStrength * gap;
}

// ─────────────────────────────────────────────────────────────
// Tareas
// ─────────────────────────────────────────────────────────────

/**
 * Algoritmo principal para TAREAS.
 *
 * Δ = w₁·f(r) + w₂·(-d̄) + idleBoost + cooldown
 */
export function calculateNewPrice(
  input: PricingInput,
  config: PricingConfig = DEFAULT_CONFIG
): PricingResult {
  const { baseCoins, currentCoins, completionRate7d, avgDifficulty } = input;

  // Sanitizar entradas
  const r = clamp(completionRate7d, 0, 1);
  const d = avgDifficulty === null ? 0 : clamp(avgDifficulty, -1, 1);

  // Señales primarias
  const fr = completionSignal(r, config.completionThresholdLow, config.completionThresholdHigh);
  const fd = -d;

  // Idle boost: si la tarea lleva mucho sin completarse, pequeño push hacia arriba
  let idle = 0;
  if (
    config.idleBoostStrength > 0 &&
    config.idleBoostAfterDays > 0 &&
    input.daysSinceLastCompletion !== null && input.daysSinceLastCompletion !== undefined &&
    input.daysSinceLastCompletion >= config.idleBoostAfterDays
  ) {
    // Crece con el log para no descontrolarse
    const factor = Math.min(2, Math.log2(input.daysSinceLastCompletion / config.idleBoostAfterDays + 1));
    idle = config.idleBoostStrength * factor;
  }

  const primary = config.weightCompletion * fr + config.weightDifficulty * fd + idle;

  // Cooldown — sólo si las señales primarias son débiles
  const cool = cooldownDelta(baseCoins, currentCoins, input.daysSinceLastPriceChange, config, Math.abs(primary));

  let delta = primary + cool;
  delta = clamp(delta, -config.maxDailyChange, config.maxDailyChange);

  // Aplicar al precio actual
  let proposed = Math.round(currentCoins * (1 + delta));

  // Si el cooldown es la única señal y el redondeo absorbió todo el
  // movimiento, garantizar al menos 1 unidad de progreso hacia base.
  if (proposed === currentCoins && Math.abs(cool) > 0 && Math.abs(primary) < 1e-6) {
    if (cool > 0 && currentCoins < baseCoins) proposed = currentCoins + 1;
    else if (cool < 0 && currentCoins > baseCoins) proposed = currentCoins - 1;
  }

  // Acotar al rango [base·min, base·max]
  const floor = Math.max(1, Math.round(baseCoins * config.minMultiplier));
  const ceil  = Math.max(floor, Math.round(baseCoins * config.maxMultiplier));
  const newCoins = clamp(proposed, floor, ceil);

  const reason = pickReason(fr, fd, idle, cool, newCoins - currentCoins);

  return {
    newCoins,
    oldCoins: currentCoins,
    delta,
    reason,
    changed: newCoins !== currentCoins,
  };
}

function pickReason(
  fr: number,
  fd: number,
  idle: number,
  cool: number,
  diff: number
): PriceChangeReason {
  if (diff === 0) return 'no_change';

  const completionContributes = Math.abs(fr) > 0;
  const difficultyContributes = Math.abs(fd) > 0;
  const idleContributes = Math.abs(idle) > 0;
  const coolContributes = Math.abs(cool) > 0;

  const signals = [completionContributes, difficultyContributes, idleContributes].filter(Boolean).length;
  if (signals >= 2) return 'combined';

  if (completionContributes) return fr > 0 ? 'low_completion' : 'high_completion';
  if (difficultyContributes) return fd > 0 ? 'difficult_feedback' : 'easy_feedback';
  if (idleContributes) return 'idle_boost';
  if (coolContributes) return 'cooldown_to_base';
  return 'no_change';
}

// ─────────────────────────────────────────────────────────────
// Rewards
// ─────────────────────────────────────────────────────────────

/**
 * Algoritmo para REWARDS.
 *
 * Δ = w₃·g(redemption_rate) + cooldown
 *
 *   · Mucha redención → encarece (anti-inflación).
 *   · Poca redención  → abarata (incentiva probarlo).
 */
export function calculateNewRewardPrice(
  input: RewardPricingInput,
  config: PricingConfig = DEFAULT_CONFIG
): RewardPricingResult {
  const { baseCost, currentCost, redemptionRate } = input;

  const rate = Math.max(0, redemptionRate);
  const g = redemptionSignal(rate, config.rewardThresholdLow, config.rewardThresholdHigh);

  const primary = config.weightRedemption * g;

  const cool = cooldownDelta(baseCost, currentCost, input.daysSinceLastPriceChange, config, Math.abs(primary));

  let delta = primary + cool;
  delta = clamp(delta, -config.maxDailyChange, config.maxDailyChange);

  let proposed = Math.round(currentCost * (1 + delta));

  if (proposed === currentCost && Math.abs(cool) > 0 && Math.abs(primary) < 1e-6) {
    if (cool > 0 && currentCost < baseCost) proposed = currentCost + 1;
    else if (cool < 0 && currentCost > baseCost) proposed = currentCost - 1;
  }

  const floor = Math.max(1, Math.round(baseCost * config.minMultiplier));
  const ceil  = Math.max(floor, Math.round(baseCost * config.maxMultiplier));
  const newCost = clamp(proposed, floor, ceil);

  const reason = pickRewardReason(g, cool, newCost - currentCost);

  return {
    newCost,
    oldCost: currentCost,
    delta,
    reason,
    changed: newCost !== currentCost,
  };
}

function pickRewardReason(g: number, cool: number, diff: number): PriceChangeReason {
  if (diff === 0) return 'no_change';
  if (Math.abs(g) > 0 && Math.abs(cool) > 0) return 'combined';
  if (g > 0) return 'high_redemption';
  if (g < 0) return 'low_redemption';
  if (Math.abs(cool) > 0) return 'cooldown_to_base';
  return 'no_change';
}

/**
 * Helper: derivar tendencia (para el badge del frontend) a partir
 * de la diferencia entre new y old.
 */
export function priceTrendOf(oldVal: number, newVal: number): 'up' | 'down' | 'stable' {
  if (newVal > oldVal) return 'up';
  if (newVal < oldVal) return 'down';
  return 'stable';
}
