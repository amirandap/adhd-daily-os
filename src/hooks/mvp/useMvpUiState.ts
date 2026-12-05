import { useReducer } from 'react';
import type { Reward } from '../../models/interfaces';
import type { MotivationalPhrase } from '../../utils/motivationalPhrases';
import type { ActiveUndo } from '../../utils/purchaseUndo';

// Local UI state consolidated via reducer
export type UIState = {
  showCelebration: boolean;
  celebrationPhrase: MotivationalPhrase | null;
  selectedReward: Reward | null;
  redeemError: string | null;
  showFeedbackModal: boolean;
  pendingTaskId: string | null;
  showRewardAnimation: boolean;
  rewardAnimationData: { name: string; emoji: string; cost: number } | null;
  showShopKid: boolean;
  showConfirmationKid: boolean;
  pendingRewardKid: Reward | null;
  showToast: boolean;
  toastData: { name: string; emoji: string; undo?: ActiveUndo | null } | null;
};

type UIAction = {
  [K in keyof UIState]: { type: 'SET'; key: K; value: UIState[K] }
}[keyof UIState];

const uiReducer = (state: UIState, action: UIAction): UIState => {
  switch (action.type) {
    case 'SET':
      return { ...state, [action.key]: action.value };
    default:
      return state;
  }
};

const initialUIState: UIState = {
  showCelebration: false,
  celebrationPhrase: null,
  selectedReward: null,
  redeemError: null,
  showFeedbackModal: false,
  pendingTaskId: null,
  showRewardAnimation: false,
  rewardAnimationData: null,
  showShopKid: false,
  showConfirmationKid: false,
  pendingRewardKid: null,
  showToast: false,
  toastData: null,
};

/**
 * Consolidates the ~18 UI flags of MVPView behind a reducer, exposing the exact
 * same setter/value API the component used inline. Behavior is unchanged — this
 * is a pure structural extraction.
 */
export function useMvpUiState() {
  const [uiState, dispatchUI] = useReducer(uiReducer, initialUIState);

  const {
    showCelebration,
    celebrationPhrase,
    selectedReward,
    redeemError,
    showFeedbackModal,
    pendingTaskId,
    showRewardAnimation,
    rewardAnimationData,
    showShopKid,
    showConfirmationKid,
    pendingRewardKid,
    showToast,
    toastData,
  } = uiState;

  // Helper setters keeping previous API
  const setShowCelebration = (v: boolean) => dispatchUI({ type: 'SET', key: 'showCelebration', value: v });
  const setCelebrationPhrase = (v: MotivationalPhrase | null) => dispatchUI({ type: 'SET', key: 'celebrationPhrase', value: v });
  const setSelectedReward = (v: Reward | null) => dispatchUI({ type: 'SET', key: 'selectedReward', value: v });
  const setRedeemError = (v: string | null) => dispatchUI({ type: 'SET', key: 'redeemError', value: v });
  const setShowFeedbackModal = (v: boolean) => dispatchUI({ type: 'SET', key: 'showFeedbackModal', value: v });
  const setPendingTaskId = (v: string | null) => dispatchUI({ type: 'SET', key: 'pendingTaskId', value: v });
  const setShowRewardAnimation = (v: boolean) => dispatchUI({ type: 'SET', key: 'showRewardAnimation', value: v });
  const setRewardAnimationData = (v: { name: string; emoji: string; cost: number } | null) => dispatchUI({ type: 'SET', key: 'rewardAnimationData', value: v });
  const setShowShopKid = (v: boolean) => dispatchUI({ type: 'SET', key: 'showShopKid', value: v });
  const setShowConfirmationKid = (v: boolean) => dispatchUI({ type: 'SET', key: 'showConfirmationKid', value: v });
  const setPendingRewardKid = (v: Reward | null) => dispatchUI({ type: 'SET', key: 'pendingRewardKid', value: v });
  const setShowToast = (v: boolean) => dispatchUI({ type: 'SET', key: 'showToast', value: v });
  const setToastData = (v: { name: string; emoji: string; undo?: ActiveUndo | null } | null) => dispatchUI({ type: 'SET', key: 'toastData', value: v });

  return {
    // values
    showCelebration,
    celebrationPhrase,
    selectedReward,
    redeemError,
    showFeedbackModal,
    pendingTaskId,
    showRewardAnimation,
    rewardAnimationData,
    showShopKid,
    showConfirmationKid,
    pendingRewardKid,
    showToast,
    toastData,
    // setters
    setShowCelebration,
    setCelebrationPhrase,
    setSelectedReward,
    setRedeemError,
    setShowFeedbackModal,
    setPendingTaskId,
    setShowRewardAnimation,
    setRewardAnimationData,
    setShowShopKid,
    setShowConfirmationKid,
    setPendingRewardKid,
    setShowToast,
    setToastData,
  };
}

export type MvpUiState = ReturnType<typeof useMvpUiState>;
