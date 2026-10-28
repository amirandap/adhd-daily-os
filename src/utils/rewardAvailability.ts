import type { Reward } from '../models/interfaces';

export interface RewardAvailability {
  /** Alcanza el saldo y no hay actividades pendientes que la bloqueen. */
  affordable: boolean;
  /** Texto de bloqueo por actividades pendientes (null si no hay). */
  blocked: string | null;
  /** Nombres de las actividades que faltan, separados por coma. */
  missingNames: string;
  /** Monedas que faltan (0 si alcanza). */
  missing: number;
  /** El premio no cuesta nada. */
  isFree: boolean;
}

/**
 * Lo que ya sabe el cliente sobre si un premio se puede canjear (el servidor tiene la última palabra).
 * Misma regla que usaba el carrusel del frontend: alcanzar el saldo no basta si faltan actividades.
 */
export function rewardAvailability(reward: Reward, balance: number): RewardAvailability {
  const isFree = reward.cost === 0;
  const missingNames = (reward.prerequisiteStatus?.missing ?? []).map(item => item.taskName).join(', ');
  const needsTasks = reward.prerequisiteStatus?.eligible === false;
  const missing = isFree ? 0 : Math.max(0, reward.cost - balance);
  return {
    affordable: missing === 0 && !needsTasks,
    blocked: needsTasks ? (missingNames ? `🔒 Primero: ${missingNames}` : '🔒 Completa tus actividades pendientes') : null,
    missingNames,
    missing,
    isFree,
  };
}
