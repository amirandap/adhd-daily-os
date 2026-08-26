/**
 * Bonus por constancia (lógica pura, sin I/O).
 *
 * ── Por qué existe ────────────────────────────────────────────────────────
 * El modelo anterior de precio dinámico para tareas (`dynamicPricing.ts`)
 * trataba la tarea como un bien escaso: si la tasa de completación caía por
 * debajo del 30 % el precio SUBÍA (hasta 2× el base), y si superaba el 80 %
 * BAJABA (hasta 0.5×). Sumado al "idle boost", que crecía cuantos más días
 * pasaban sin hacerla, la contingencia real que el sistema enseñaba era:
 * evitar una tarea paga más que hacerla.
 *
 * Eso es lo contrario de lo que se quiere para un hábito. Este módulo lo
 * reemplaza por la contingencia correcta: el precio base queda FIJO y
 * predecible, y la constancia paga un extra encima.
 *
 * ── Diseño ────────────────────────────────────────────────────────────────
 * · Se mide sobre los días PROGRAMADOS de la tarea, no sobre los 7 días
 *   corridos: una tarea de martes y jueves hecha ambos días es constancia
 *   perfecta, y medirla contra 7 la castigaría por días en que nunca tocaba.
 * · Ventana móvil, no racha consecutiva: fallar un día baja el ratio en vez
 *   de resetear el progreso a cero. Evita el "no rompas la cadena", que
 *   funciona como castigo creciente y genera ansiedad.
 * · El bonus solo SUMA. El costo de respuesta vive en `punishments`, aplicado
 *   a mano por el padre — nunca de forma automática.
 *
 * El invariante que sostiene todo: el bonus es monótono no decreciente en
 * los días completados. Está fijado por test en `tests/consistency.test.ts`.
 */

export interface ConsistencyTier {
  /** Ratio mínimo (0–1) de días programados completados para alcanzar el escalón. */
  minRatio: number;
  /** Monedas extra que paga el escalón. Siempre >= 0. */
  bonusCoins: number;
  /** Texto corto para que la UI explique POR QUÉ se pagó el extra. */
  label: string;
}

export const DEFAULT_CONSISTENCY_TIERS: ConsistencyTier[] = [
  { minRatio: 0.5, bonusCoins: 1, label: 'Vas bien' },
  { minRatio: 0.8, bonusCoins: 2, label: '¡Muy constante!' },
  { minRatio: 1.0, bonusCoins: 3, label: '¡Semana perfecta!' },
];

/** Tamaño de la ventana móvil, en días. */
export const CONSISTENCY_WINDOW_DAYS = 7;

/**
 * Días programados mínimos en la ventana para que aplique el bonus.
 *
 * Sin este piso, una tarea de 1 día por semana llegaría a "constancia
 * perfecta" haciéndose una sola vez y cobraría el mismo extra que una rutina
 * diaria sostenida 7 de 7.
 */
export const MIN_SCHEDULED_DAYS_FOR_BONUS = 3;

export interface ConsistencyWindow {
  /** Días distintos de la ventana en que la tarea se completó. */
  completedDays: number;
  /** Días de la ventana en que la tarea estaba programada. */
  scheduledDays: number;
}

export interface ConsistencyBonusResult {
  bonusCoins: number;
  /** 0–1. Días completados sobre días programados. */
  ratio: number;
  /** Escalón alcanzado, o null si no hubo bonus. */
  tier: ConsistencyTier | null;
}

/**
 * Fracción de días programados que se completaron (0–1).
 * Acotado a [0, 1] y a prueba de división por cero: los datos pueden quedar
 * inconsistentes si `days_of_week` cambia después de completar la tarea.
 */
export function consistencyRatio(window: ConsistencyWindow): number {
  const scheduled = Math.max(0, Math.floor(window.scheduledDays));
  if (scheduled <= 0) return 0;

  const completed = Math.max(0, Math.floor(window.completedDays));
  return Math.min(1, completed / scheduled);
}

/**
 * Monedas extra por constancia.
 *
 * Elige, entre los escalones alcanzados, el de MAYOR `bonusCoins` — no el
 * último de la lista. Así la monotonía se cumple por construcción aunque
 * alguien configure escalones desordenados: subir el ratio solo puede
 * agrandar el conjunto de escalones elegibles, nunca achicarlo.
 */
export function consistencyBonus(
  window: ConsistencyWindow,
  tiers: ConsistencyTier[] = DEFAULT_CONSISTENCY_TIERS
): ConsistencyBonusResult {
  const ratio = consistencyRatio(window);
  const scheduled = Math.max(0, Math.floor(window.scheduledDays));

  if (scheduled < MIN_SCHEDULED_DAYS_FOR_BONUS) {
    return { bonusCoins: 0, ratio, tier: null };
  }

  // Tolerancia para que un ratio como 0.7999999 no pierda el escalón de 0.8.
  const EPSILON = 1e-9;
  const reached = tiers.filter(tier => ratio + EPSILON >= tier.minRatio);

  const best = reached.reduce<ConsistencyTier | null>(
    (mejor, tier) =>
      mejor === null || tier.bonusCoins > mejor.bonusCoins ? tier : mejor,
    null
  );

  return {
    bonusCoins: Math.max(0, best?.bonusCoins ?? 0),
    ratio,
    tier: best,
  };
}
