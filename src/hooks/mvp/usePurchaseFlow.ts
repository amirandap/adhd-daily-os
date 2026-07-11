import { Logger } from '../../utils/logger';
import { SoundService } from '../../services';
import type { Reward } from '../../models/interfaces';
import type { MvpUiState } from './useMvpUiState';

interface UsePurchaseFlowParams {
  ui: MvpUiState;
  redeemRewardAction: (rewardId: string) => Promise<boolean>;
}

/**
 * Encapsulates the three distinct purchase flows of MVPView — the adult reward
 * info modal, the classic shop, and the kid shop — each with its own
 * confirm/cancel/receipt handling. Pure structural extraction: no logic,
 * timing, or messaging is changed.
 */
export function usePurchaseFlow({ ui, redeemRewardAction }: UsePurchaseFlowParams) {
  const redeemReward = async (reward: Reward) => {
    ui.setRedeemError(null);
    try {
      const updatedStats = await redeemRewardAction(reward.id);

      if (updatedStats) {
        SoundService.playPurchase();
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
      const msg = error instanceof Error ? error.message : String(error);
      if (msg.includes('cooldown_active') || msg.includes('5 minutos')) {
        ui.setRedeemError('⏳ Debes esperar 5 minutos antes de volver a canjear este premio.');
        // Auto-close the modal after showing the message
        setTimeout(() => {
          ui.setRedeemError(null);
          ui.setSelectedReward(null);
        }, 3500);
      } else {
        // Other errors: close modal
        ui.setSelectedReward(null);
      }
    }
  };

  const handleRewardAnimationComplete = () => {
    ui.setShowRewardAnimation(false);
    ui.setRewardAnimationData(null);
  };

  // Funciones para la tienda
  const handleShopRedeemRequest = (reward: Reward) => {
    // Establecer directamente la recompensa en estado
    ui.setPendingReward(reward);
    ui.setShowConfirmation(true);
  };

  const handleConfirmPurchase = async () => {
    if (!ui.pendingReward) return;

    try {
      // Llamada al contexto para redimir la recompensa
      const updatedStats = await redeemRewardAction(ui.pendingReward.id);

      if (updatedStats) {
        // Cerrar confirmación y tienda
        ui.setShowConfirmation(false);
        ui.setShowShop(false);

        // Mostrar recibo
        ui.setReceiptData({
          name: ui.pendingReward.name,
          emoji: ui.pendingReward.emoji || '🎁', // Con fallback
          cost: ui.pendingReward.cost,
        });
        ui.setShowReceipt(true);

        // Limpiar recompensa pendiente
        ui.setPendingReward(null);

        // 🔊 Sonido de compra exitosa
        SoundService.playPurchase();
      }
    } catch (error) {
      Logger.error('Error redeeming reward:', error);
      ui.setShowConfirmation(false);
      ui.setPendingReward(null);
    }
  };

  const handleCancelPurchase = () => {
    ui.setShowConfirmation(false);
    ui.setPendingReward(null);
  };

  const handleReceiptComplete = () => {
    ui.setShowReceipt(false);
    ui.setReceiptData(null);
  };

  // Funciones para la tienda KID (versión game-style)
  const handleShopKidRedeemRequest = (reward: Reward) => {
    // Establecer directamente la recompensa en estado
    ui.setPendingRewardKid(reward);
    ui.setShowConfirmationKid(true);
  };

  const handleConfirmPurchaseKid = async () => {
    if (!ui.pendingRewardKid) return;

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
        });
        ui.setShowToast(true);

        // Limpiar recompensa pendiente
        ui.setPendingRewardKid(null);

        // 🔊 Sonido de compra exitosa
        SoundService.playPurchase();
      }
    } catch (error) {
      Logger.error('Error redeeming reward:', error);
      ui.setShowConfirmationKid(false);
      ui.setPendingRewardKid(null);
    }
  };

  const handleCancelPurchaseKid = () => {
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
    handleShopRedeemRequest,
    handleConfirmPurchase,
    handleCancelPurchase,
    handleReceiptComplete,
    handleShopKidRedeemRequest,
    handleConfirmPurchaseKid,
    handleCancelPurchaseKid,
    handleToastComplete,
    showRewardInfo,
    handleRewardClick,
  };
}
