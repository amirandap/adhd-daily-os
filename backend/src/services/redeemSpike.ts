/**
 * Cálculo puro del spike de precio por canje (apagado por defecto; ver
 * `applyRedeemPriceSpike` en routes/rewards-redemption.ts).
 */

export const REDEEM_MULTIPLIER = 1.5;
/** Tope: el precio nunca supera 3× base_cost. */
export const MAX_MULTIPLIER = 3.0;

/**
 * Precio tras un canje: `cost × 1.5`, capeado en `base_cost × 3`. Devuelve
 * `null` si no hay cambio (base_cost inválido, o ya en el cap).
 */
export function computeSpikeCost(cost: number, baseCost: number): number | null {
  if (!(baseCost > 0)) return null;
  const next = Math.min(Math.round(cost * REDEEM_MULTIPLIER), Math.round(baseCost * MAX_MULTIPLIER));
  return next === cost ? null : next;
}
