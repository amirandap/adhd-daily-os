import type { Reward } from '../models/interfaces';

/** Alto de una ficha de premio (clases de Tailwind literales para que se generen): único lugar donde se cambia. */
export const REWARD_TILE_HEIGHT = 'h-[7.25rem]';
export const REWARD_TILE_ROW_HEIGHT = 'auto-rows-[7.25rem]';

export interface RewardAvailability {
  /** Alcanza el saldo y no hay requisitos pendientes. */
  affordable: boolean;
  /** Motivo de bloqueo por requisitos (null si no hay). */
  blocked: string | null;
  /** Monedas que faltan (0 si alcanza). */
  missing: number;
}

/** Lo que ya sabe el cliente sobre si un premio se puede canjear (el servidor tiene la última palabra). */
export function rewardAvailability(reward: Reward, coins: number): RewardAvailability {
  const status = reward.prerequisiteStatus;
  let blocked: string | null = null;
  if (status && !status.eligible) {
    const pending = status.requirements.filter(item => item.appliesToday && !item.completedToday).map(item => item.taskName);
    blocked = pending.length ? `🔒 Primero: ${pending.join(', ')}` : '🔒 Completa tus actividades pendientes';
  }
  const missing = Math.max(0, reward.cost - coins);
  return { affordable: !blocked && missing === 0, blocked, missing };
}
