// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';

vi.mock('../../src/utils/sounds', () => ({
  soundPlayer: { playPurchase: vi.fn(), playError: vi.fn() },
}));
vi.mock('../../src/utils/logger', () => ({
  Logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

import { usePurchaseFlow } from '../../src/hooks/mvp/usePurchaseFlow';
import { ApiError } from '../../src/core/services/api.service';
import type { MvpUiState } from '../../src/hooks/mvp/useMvpUiState';
import type { Reward } from '../../src/models/interfaces';

const reward = (id: string): Reward => ({ id, name: `Premio ${id}`, emoji: '🎁', cost: 5 }) as unknown as Reward;

function makeUi(pending: Reward | null) {
  return {
    pendingRewardKid: pending,
    setRedeemError: vi.fn(),
    setSelectedReward: vi.fn(),
    setPendingRewardKid: vi.fn(),
    setShowConfirmationKid: vi.fn(),
    setShowShopKid: vi.fn(),
    setToastData: vi.fn(),
    setShowToast: vi.fn(),
    setRewardAnimationData: vi.fn(),
    setShowRewardAnimation: vi.fn(),
  };
}

function setup(pending: Reward | null, redeem: (id: string) => Promise<{ undo: null }>) {
  const ui = makeUi(pending);
  const hook = renderHook(() => usePurchaseFlow({ ui: ui as unknown as MvpUiState, redeemRewardAction: redeem }));
  return { ui, ...hook };
}

describe('usePurchaseFlow', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  it('double-tap on confirm sends ONE redeem', async () => {
    let resolve!: (v: { undo: null }) => void;
    const redeem = vi.fn(() => new Promise<{ undo: null }>(r => { resolve = r; }));
    const { ui, result } = setup(reward('a'), redeem);

    let p1!: Promise<void>;
    let p2!: Promise<void>;
    act(() => {
      p1 = result.current.handleConfirmPurchaseKid();
      p2 = result.current.handleConfirmPurchaseKid();
    });
    expect(redeem).toHaveBeenCalledTimes(1);
    await act(async () => { resolve({ undo: null }); await Promise.all([p1, p2]); });
    expect(redeem).toHaveBeenCalledTimes(1);
    expect(ui.setShowToast).toHaveBeenCalledTimes(1);

    // The lock is released afterwards: a later confirm may go through.
    await act(async () => {
      const p = result.current.handleConfirmPurchaseKid();
      resolve({ undo: null });
      await p;
    });
    expect(redeem).toHaveBeenCalledTimes(2);
  });

  it('releases the lock after a failed redeem', async () => {
    const redeem = vi.fn().mockRejectedValue(new Error('boom'));
    const { result } = setup(reward('a'), redeem);
    await act(async () => { await result.current.handleConfirmPurchaseKid(); });
    await act(async () => { await result.current.handleConfirmPurchaseKid(); });
    expect(redeem).toHaveBeenCalledTimes(2);
  });

  describe('error auto-close timer', () => {
    async function failConfirm(redeem = vi.fn().mockRejectedValue(new ApiError('Cooldown', { status: 429, code: 'COOLDOWN_ACTIVE' }))) {
      const ctx = setup(reward('a'), redeem);
      await act(async () => { await ctx.result.current.handleConfirmPurchaseKid(); });
      return ctx;
    }

    it('shows the error and auto-closes after 3.5s', async () => {
      const { ui } = await failConfirm();
      expect(ui.setRedeemError).toHaveBeenCalledWith(expect.stringContaining('5 minutos'));
      expect(ui.setShowConfirmationKid).not.toHaveBeenCalled();
      act(() => { vi.advanceTimersByTime(3499); });
      expect(ui.setPendingRewardKid).not.toHaveBeenCalled();
      act(() => { vi.advanceTimersByTime(1); });
      expect(ui.setShowConfirmationKid).toHaveBeenCalledWith(false);
      expect(ui.setPendingRewardKid).toHaveBeenCalledWith(null);
    });

    it('requesting a new reward cancels the old timer (it must not close the newer confirmation)', async () => {
      const { ui, result } = await failConfirm();
      act(() => { result.current.handleShopKidRedeemRequest(reward('b')); });
      ui.setShowConfirmationKid.mockClear();
      ui.setPendingRewardKid.mockClear();
      act(() => { vi.advanceTimersByTime(10_000); });
      expect(ui.setShowConfirmationKid).not.toHaveBeenCalledWith(false);
      expect(ui.setPendingRewardKid).not.toHaveBeenCalledWith(null);
      expect(vi.getTimerCount()).toBe(0);
    });

    it('cancelling clears the timer', async () => {
      const { ui, result } = await failConfirm();
      act(() => { result.current.handleCancelPurchaseKid(); });
      expect(vi.getTimerCount()).toBe(0);
      expect(ui.setShowConfirmationKid).toHaveBeenCalledTimes(1);
      act(() => { vi.advanceTimersByTime(10_000); });
      expect(ui.setShowConfirmationKid).toHaveBeenCalledTimes(1);
    });

    it('unmount clears the timer', async () => {
      const { ui, unmount } = await failConfirm();
      unmount();
      expect(vi.getTimerCount()).toBe(0);
      ui.setPendingRewardKid.mockClear();
      act(() => { vi.advanceTimersByTime(10_000); });
      expect(ui.setPendingRewardKid).not.toHaveBeenCalled();
    });

    it('a second failure replaces (not stacks) the timer', async () => {
      const { result } = await failConfirm();
      await act(async () => { await result.current.handleConfirmPurchaseKid(); });
      expect(vi.getTimerCount()).toBe(1);
    });

    it('classic redeemReward: new attempt clears the previous error timer', async () => {
      const redeem = vi.fn().mockRejectedValueOnce(new Error('x')).mockResolvedValueOnce({ undo: null });
      const { ui, result } = setup(null, redeem);
      await act(async () => { await result.current.redeemReward(reward('a')); });
      expect(vi.getTimerCount()).toBe(1);
      await act(async () => { await result.current.redeemReward(reward('a')); });
      expect(vi.getTimerCount()).toBe(0);
      ui.setSelectedReward.mockClear();
      act(() => { vi.advanceTimersByTime(10_000); });
      expect(ui.setSelectedReward).not.toHaveBeenCalled();
    });
  });
});
