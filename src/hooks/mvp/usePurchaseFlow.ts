import { useEffect, useRef } from 'react';
import { Logger } from '../../utils/logger';
import { soundPlayer } from '../../utils/sounds';
import { ApiError } from '../../core/services/api.service';
import type { Reward } from '../../models/interfaces';
import type { MvpUiState } from './useMvpUiState';
import type { RedeemOutcome } from '../../context/RewardContext';

interface UsePurchaseFlowParams {
  ui: MvpUiState;
  redeemRewardAction: (rewardId: string) => Promise<RedeemOutcome>;
}

const COOLDOWN_MESSAGE = '⏳ Debes esperar 5 minutos antes de volver a canjear este premio.';

/**
 * Contadores que acompañan a cada código de límite en `details`. Se ramifica
 * por `code`, nunca por el texto del mensaje: el copy en español del backend
 * puede reescribirse sin romper estos flujos.
 *
 * Las claves son los códigos del catálogo (`backend/src/errors.ts`) en
 * SCREAMING_SNAKE_CASE. `normalizeCode` sube a mayúsculas lo que venga, así
 * que un backend viejo que aún mande sólo `error: 'daily_limit_reached'`
 * sigue entrando por la misma rama.
 */
const LIMIT_COUNTERS: Record<string, { count: string; limit: string }> = {
  DAILY_LIMIT_REACHED: { count: 'dailyCount', limit: 'dailyLimit' },
  WEEKLY_LIMIT_REACHED: { count: 'weeklyCount', limit: 'weeklyLimit' },
  GLOBAL_LIMIT_REACHED: { count: 'globalCount', limit: 'globalLimit' },
};

function normalizeCode(code: string | null): string | null {
  return code ? code.toUpperCase() : null;
}

function toNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/**
 * `ApiError.details` recoge todo lo que no sea `error`/`message`/`code`, así
 * que los datos estructurados llegan planos y, además, anidados bajo
 * `details`. Se leen los dos, con el plano primero.
 */
function detail(error: ApiError, key: string): number | null {
  const flat = toNumber(error.details[key]);
  if (flat !== null) return flat;
  const nested = error.details.details;
  if (nested && typeof nested === 'object') {
    return toNumber((nested as Record<string, unknown>)[key]);
  }
  return null;
}

export function describeRedeemError(error: unknown): string {
  const fallback = error instanceof Error ? error.message : String(error);
  if (!(error instanceof ApiError)) return fallback;

  const code = normalizeCode(error.code);

  if (code === 'COOLDOWN_ACTIVE') return COOLDOWN_MESSAGE;
  if (code === 'REWARD_PREREQUISITES_NOT_MET') {
    const missing = error.details.missing;
    if (Array.isArray(missing)) {
      const names = missing
        .map(item => item && typeof item === 'object' && 'taskName' in item
          ? String((item as {taskName: unknown}).taskName)
          : '')
        .filter(Boolean);
      if (names.length) return `🔒 Primero completa: ${names.join(', ')}`;
    }
    return '🔒 Completa tus actividades pendientes antes de canjear.';
  }
  if (code === 'REWARD_LOCKED_BY_WINDOW') return `🕒 ${error.message}`;

  const counters = code ? LIMIT_COUNTERS[code] : undefined;
  if (counters) {
    const count = detail(error, counters.count);
    const limit = detail(error, counters.limit);
    return count !== null && limit !== null
      ? `🚫 ${error.message} Llevas ${count} de ${limit}.`
      : `🚫 ${error.message}`;
  }

  const required = detail(error, 'required');
  const available = detail(error, 'available');
  if (required !== null && available !== null) {
    return `🪙 Te faltan ${required - available} monedas para este premio.`;
  }

  return error.message || fallback;
}

/**
 * Encapsulates the three distinct purchase flows of MVPView — the adult reward
 * info modal, the classic shop, and the kid shop — each with its own
 * confirm/cancel/receipt handling. Los tres muestran el error al usuario vía
 * `describeRedeemError` y se auto-cierran a los 3.5s.
 */
export function usePurchaseFlow({ ui, redeemRewardAction }: UsePurchaseFlowParams) {
  // Timer del auto-cierre tras error: un solo timer vivo, cancelable.
  const errorTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Candado contra doble toque en confirmar compra.
  const confirmingKidRef = useRef(false);
  const clearErrorTimer = () => {
    if (errorTimerRef.current) {
      clearTimeout(errorTimerRef.current);
      errorTimerRef.current = null;
    }
  };
  useEffect(() => clearErrorTimer, []);

  const redeemReward = async (reward: Reward) => {
    clearErrorTimer();
    ui.setRedeemError(null);
    try {
      const updatedStats = await redeemRewardAction(reward.id);

      if (updatedStats) {
        soundPlayer.playPurchase();
        ui.setRewardAnimationData({
          name: reward.name,
          emoji: reward.emoji || '🎁',
          cost: reward.cost
        });
        ui.setShowRewardAnimation(true);
      }
      // Close modal only after success
      ui.setSelectedReward(null);
    } catch (error) {
      Logger.error('Error redeeming reward:', error);
      ui.setRedeemError(describeRedeemError(error));
      // Auto-close the modal after showing the message
      clearErrorTimer();
      errorTimerRef.current = setTimeout(() => {
        errorTimerRef.current = null;
        ui.setRedeemError(null);
        ui.setSelectedReward(null);
      }, 3500);
    }
  };

  const handleRewardAnimationComplete = () => {
    ui.setShowRewardAnimation(false);
    ui.setRewardAnimationData(null);
  };

  // Funciones para la tienda KID (versión game-style)
  const handleShopKidRedeemRequest = (reward: Reward) => {
    clearErrorTimer();
    ui.setRedeemError(null);
    // Establecer directamente la recompensa en estado
    ui.setPendingRewardKid(reward);
    ui.setShowConfirmationKid(true);
  };

  const handleConfirmPurchaseKid = async () => {
    if (!ui.pendingRewardKid) return;
    if (confirmingKidRef.current) return;
    confirmingKidRef.current = true;

    clearErrorTimer();
    ui.setRedeemError(null);
    try {
      // Llamada al contexto para redimir la recompensa
      const updatedStats = await redeemRewardAction(ui.pendingRewardKid.id);

      if (updatedStats) {
        // Cerrar confirmación y tienda
        ui.setShowConfirmationKid(false);
        ui.setShowShopKid(false);

        // Mostrar toast de éxito con confetti
        ui.setToastData({
          name: ui.pendingRewardKid.name,
          emoji: ui.pendingRewardKid.emoji || '🎁', // Con fallback
          undo: updatedStats.undo,
        });
        ui.setShowToast(true);

        // Limpiar recompensa pendiente
        ui.setPendingRewardKid(null);

        // 🔊 Sonido de compra exitosa
        soundPlayer.playPurchase();
      }
    } catch (error) {
      Logger.error('Error redeeming reward:', error);
      ui.setRedeemError(describeRedeemError(error));
      // Auto-close after showing the message
      clearErrorTimer();
      errorTimerRef.current = setTimeout(() => {
        errorTimerRef.current = null;
        ui.setRedeemError(null);
        ui.setShowConfirmationKid(false);
        ui.setPendingRewardKid(null);
      }, 3500);
    } finally {
      confirmingKidRef.current = false;
    }
  };

  const handleCancelPurchaseKid = () => {
    clearErrorTimer();
    ui.setRedeemError(null);
    ui.setShowConfirmationKid(false);
    ui.setPendingRewardKid(null);
  };

  const handleToastComplete = () => {
    ui.setShowToast(false);
    ui.setToastData(null);
  };

  const showRewardInfo = (reward: Reward) => {
    // Establecer directamente la recompensa en estado
    ui.setSelectedReward(reward);
  };

  const handleRewardClick = (reward: Reward) => {
    showRewardInfo(reward);
  };

  return {
    redeemReward,
    handleRewardAnimationComplete,
    handleShopKidRedeemRequest,
    handleConfirmPurchaseKid,
    handleCancelPurchaseKid,
    handleToastComplete,
    showRewardInfo,
    handleRewardClick,
  };
}
