/**
 * Dynamic Pricing Service (pure logic, side-effect free)
 *
 * Calcula el nuevo valor en monedas (🪙) de una tarea basándose en
 * señales agregadas de los últimos N días: tasa de completación y
 * promedio de feedback de dificultad.
 *
 * Toda la I/O (consultas a `activity_log`, UPDATE de `tasks`, INSERT
 * en `task_price_history`) se hace en `jobs/dailyPriceAdjustment.ts`,
 * que orquesta este servicio. Esto mantiene el algoritmo testeable
 * de manera trivial.
 *
 * Ver: docs/DYNAMIC_PRICING.md
 */

export type PriceChangeReason =
  | 'low_completion'
  | 'high_completion'
  | 'difficult_feedback'
  | 'easy_feedback'
  | 'combined'
  | 'no_change';

export interface PricingConfig {
  /** Ventana histórica analizada (días). Default: 7 */
  lookbackDays: number;

  /** Pesos de las señales (deberían sumar ~1.0) */
  weightCompletion: number; // w1
  weightDifficulty: number; // w2

  /** Umbrales de completion_rate */
  completionThresholdLow: number;  // < → sube precio
  completionThresholdHigh: number; // > → baja precio

  /** Límites de seguridad */
  minMultiplier: number;   // ej. 0.5 → no baja del 50% del base
  maxMultiplier: number;   // ej. 2.0 → no sube del 200% del base
  maxDailyChange: number;  // ej. 0.2 → cambio máx por ejecución (±20%)
}

export const DEFAULT_CONFIG: PricingConfig = {
  lookbackDays: 7,
  weightCompletion: 0.7,
  weightDifficulty: 0.3,
  completionThresholdLow: 0.30,
  completionThresholdHigh: 0.80,
  minMultiplier: 0.5,
  maxMultiplier: 2.0,
  maxDailyChange: 0.2,
};

export interface PricingInput {
  taskId: string;
  baseCoins: number;
  currentCoins: number;
  /** 0–1: días completada / días disponible en la ventana */
  completionRate7d: number;
  /** -1 (angry) … 0 (neutral) … +1 (happy) — null si no hay datos */
  avgDifficulty: number | null;
}

export interface PricingResult {
  newCoins: number;
  oldCoins: number;
  delta: number;          // variación normalizada aplicada (-maxDailyChange .. +maxDailyChange)
  reason: PriceChangeReason;
  changed: boolean;       // true si newCoins !== currentCoins
}

/** Clamps a value between min and max */
const clamp = (v: number, min: number, max: number): number =>
  Math.min(Math.max(v, min), max);

/**
 * Función f(r) sobre completion_rate.
 * Retorna positivo si la tarea se incumple mucho (sube precio),
 * negativo si se cumple muchísimo (baja precio), 0 en zona neutra.
 *
 * Se interpola linealmente entre los umbrales:
 *   r = 0   →  +1.0   (no se completa nunca → +precio)
 *   r = low →   0
 *   r = high→   0
 *   r = 1   →  -1.0   (siempre se completa → -precio)
 */
export function completionSignal(
  r: number,
  low: number,
  high: number
): number {
  if (r < low)  return (low - r) / Math.max(low, 1e-6);          // 0..+1
  if (r > high) return (high - r) / Math.max(1 - high, 1e-6);    // 0..-1
  return 0;
}

/**
 * Algoritmo principal: lógica pura, sin I/O.
 *
 * Δ = w1·f(r) + w2·(-d̄)
 *
 * El delta se interpreta como fracción del precio actual y se acota
 * por maxDailyChange. El precio resultante también se acota entre
 * baseCoins·minMultiplier y baseCoins·maxMultiplier.
 */
export function calculateNewPrice(
  input: PricingInput,
  config: PricingConfig = DEFAULT_CONFIG
): PricingResult {
  const { baseCoins, currentCoins, completionRate7d, avgDifficulty } = input;

  // Sanitizar entradas
  const r = clamp(completionRate7d, 0, 1);
  const d = avgDifficulty === null ? 0 : clamp(avgDifficulty, -1, 1);

  // Señales
  const fr = completionSignal(r, config.completionThresholdLow, config.completionThresholdHigh);
  const fd = -d; // angry (-1) → +precio; happy (+1) → -precio

  // Delta combinado, acotado por maxDailyChange
  let delta = config.weightCompletion * fr + config.weightDifficulty * fd;
  delta = clamp(delta, -config.maxDailyChange, config.maxDailyChange);

  // Aplicar al precio actual
  const proposed = Math.round(currentCoins * (1 + delta));

  // Acotar al rango [base·min, base·max]
  const floor = Math.max(1, Math.round(baseCoins * config.minMultiplier));
  const ceil  = Math.max(floor, Math.round(baseCoins * config.maxMultiplier));
  const newCoins = clamp(proposed, floor, ceil);

  // Determinar reason (jerárquica)
  const reason = pickReason(fr, fd, newCoins - currentCoins);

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
  diff: number
): PriceChangeReason {
  if (diff === 0) return 'no_change';

  const completionContributes = Math.abs(fr) > 0;
  const difficultyContributes = Math.abs(fd) > 0;

  if (completionContributes && difficultyContributes) return 'combined';

  if (completionContributes) {
    return fr > 0 ? 'low_completion' : 'high_completion';
  }
  // Solo dificultad
  return fd > 0 ? 'difficult_feedback' : 'easy_feedback';
}

/**
 * Helper: derivar tendencia (para el badge del frontend) a partir
 * de la diferencia entre new y old.
 */
export function priceTrendOf(oldCoins: number, newCoins: number): 'up' | 'down' | 'stable' {
  if (newCoins > oldCoins) return 'up';
  if (newCoins < oldCoins) return 'down';
  return 'stable';
}
