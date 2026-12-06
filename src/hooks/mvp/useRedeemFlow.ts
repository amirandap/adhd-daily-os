/**
 * useRedeemFlow
 * Canje de recompensas: envuelve useRedeemReward y expone qué premios se están
 * canjeando (`redeeming`) y el `undo` activo del resultado.
 */
import { useCallback, useState } from 'react';
import { Logger } from '../../utils/logger';
import { toActiveUndo, type ActiveUndo } from '../../utils/purchaseUndo';
import { useRedeemReward } from '../mutations/useRewardMutations';
import { ApiError } from '../../services/apiFetch';
import { NEEDS_CONNECTION_MESSAGE, isNetworkError } from '../../services/offlineTasks';
import { trackEvent } from '../../utils/analytics';

/** Resultado de un canje exitoso (siempre truthy); `undo` es null si no se puede deshacer. */
export interface RedeemOutcome {
  undo: ActiveUndo | null;
}

export function useRedeemFlow() {
  const redeemAsync = useRedeemReward().mutateAsync;
  const [redeeming, setRedeeming] = useState<Record<string, boolean>>({});

  const redeemReward = useCallback(
    async (rewardId: string): Promise<RedeemOutcome> => {
      setRedeeming(prev => ({ ...prev, [rewardId]: true }));
      try {
        const response = await redeemAsync(rewardId);
        trackEvent({ name: 'reward_redeemed' });
        return { undo: toActiveUndo(response?.undo, Date.now()) };
      } catch (err) {
        Logger.error('❌ Error al redimir recompensa:', err);
        // Canjear mueve monedas: nunca se encola offline, se pide conexión con calma.
        if (isNetworkError(err)) throw new ApiError(NEEDS_CONNECTION_MESSAGE, { status: 0, code: 'offline' });
        throw err;
      } finally {
        setRedeeming(prev => {
          const { [rewardId]: _, ...rest } = prev;
          return rest;
        });
      }
    },
    [redeemAsync]
  );

  return { redeeming, redeemReward };
}
