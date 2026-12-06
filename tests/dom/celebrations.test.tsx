// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act, fireEvent } from '@testing-library/react';
import { setReducedMotion } from './helpers';

vi.mock('react-confetti', () => ({
  default: () => <div data-testid="confetti" />,
}));
vi.mock('../../src/utils/confettiManager', () => ({
  confettiManager: { register: vi.fn(), unregister: vi.fn() },
}));
vi.mock('../../src/utils/sounds', () => ({
  soundPlayer: new Proxy({}, { get: () => vi.fn() }),
}));

import { Celebration } from '../../src/components/Celebration';
import { PurchaseToast } from '../../src/components/PurchaseToast';
import { RouletteModal } from '../../src/components/RouletteModal';
import type { Task } from '../../src/models';

describe('Celebration', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    setReducedMotion(false);
  });

  it('a new onComplete identity on parent re-render does not restart the timers', () => {
    const first = vi.fn();
    const { rerender } = render(<Celebration isVisible onComplete={first} />);
    act(() => { vi.advanceTimersByTime(1500); });
    const second = vi.fn();
    rerender(<Celebration isVisible onComplete={second} />);
    act(() => { vi.advanceTimersByTime(1500); });
    const third = vi.fn();
    rerender(<Celebration isVisible onComplete={third} />);

    // 3000ms elapsed since mount: a restart would push completion to 7000ms.
    act(() => { vi.advanceTimersByTime(999); });
    expect(third).not.toHaveBeenCalled();
    act(() => { vi.advanceTimersByTime(1); });
    expect(third).toHaveBeenCalledTimes(1);
    expect(first).not.toHaveBeenCalled();
    expect(second).not.toHaveBeenCalled();

    act(() => { vi.advanceTimersByTime(10_000); });
    expect(third).toHaveBeenCalledTimes(1);
  });

  it('keeps the same phrase across parent re-renders', () => {
    const phrase = { text: '¡BONUS 3×!', emoji: '🏆', soundEffect: '¡BOOM!' };
    const { rerender } = render(<Celebration isVisible onComplete={vi.fn()} customPhrase={phrase} />);
    rerender(<Celebration isVisible onComplete={vi.fn()} customPhrase={{ ...phrase, text: 'otra' }} />);
    expect(screen.getByText('¡BONUS 3×!')).toBeInTheDocument();
    expect(screen.queryByText('otra')).toBeNull();
  });

  it('unmount clears all timers and never completes', () => {
    const onComplete = vi.fn();
    const { unmount } = render(<Celebration isVisible onComplete={onComplete} />);
    unmount();
    act(() => { vi.advanceTimersByTime(10_000); });
    expect(onComplete).not.toHaveBeenCalled();
  });

  it('renders confetti normally, then hides it after 3s', () => {
    render(<Celebration isVisible onComplete={vi.fn()} />);
    expect(screen.getByTestId('confetti')).toBeInTheDocument();
    act(() => { vi.advanceTimersByTime(3000); });
    expect(screen.queryByTestId('confetti')).toBeNull();
  });

  it('renders no confetti under reduced motion', () => {
    setReducedMotion(true);
    render(<Celebration isVisible onComplete={vi.fn()} />);
    expect(screen.queryByTestId('confetti')).toBeNull();
    expect(screen.getByRole('status')).toBeInTheDocument();
  });
});

describe('PurchaseToast', () => {
  const reward = { name: 'Helado', emoji: '🍦' };
  beforeEach(() => {
    vi.useFakeTimers();
    setReducedMotion(false);
  });

  it('has dialog semantics and shows confetti', () => {
    render(<PurchaseToast isVisible reward={reward} onComplete={vi.fn()} />);
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(dialog).toHaveAccessibleName('¡GANASTE!');
    expect(screen.getByTestId('confetti')).toBeInTheDocument();
  });

  it('renders no confetti under reduced motion', () => {
    setReducedMotion(true);
    render(<PurchaseToast isVisible reward={reward} onComplete={vi.fn()} />);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.queryByTestId('confetti')).toBeNull();
  });

  it('completes once after 2.5s + 0.5s, regardless of onComplete identity changes', () => {
    const { rerender } = render(<PurchaseToast isVisible reward={reward} onComplete={vi.fn()} />);
    const latest = vi.fn();
    rerender(<PurchaseToast isVisible reward={reward} onComplete={vi.fn()} />);
    rerender(<PurchaseToast isVisible reward={reward} onComplete={latest} />);
    act(() => { vi.advanceTimersByTime(2999); });
    expect(latest).not.toHaveBeenCalled();
    act(() => { vi.advanceTimersByTime(1); });
    expect(latest).toHaveBeenCalledTimes(1);
  });

  it('Escape dismisses and completes', () => {
    const onComplete = vi.fn();
    render(<PurchaseToast isVisible reward={reward} onComplete={onComplete} />);
    fireEvent.keyDown(document, { key: 'Escape' });
    act(() => { vi.advanceTimersByTime(400); });
    expect(onComplete).toHaveBeenCalledTimes(1);
  });
});

describe('RouletteModal', () => {
  const tasks = [
    { id: 'a', name: 'Leer', emoji: '📖', coins: 3 },
    { id: 'b', name: 'Bailar', emoji: '💃', coins: 4 },
  ] as unknown as Task[];

  beforeEach(() => {
    vi.useFakeTimers();
    setReducedMotion(false);
  });

  it('has dialog semantics with an accessible title and a labelled close button', () => {
    const onClose = vi.fn();
    render(<RouletteModal tasks={tasks} onSpin={vi.fn()} onClose={onClose} />);
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(dialog).toHaveAccessibleName(/La Ruleta del Día/);
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  async function spinToWinner() {
    const onSpin = vi.fn().mockResolvedValue(tasks[0]);
    render(<RouletteModal tasks={tasks} onSpin={onSpin} onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /gira la ruleta/i }));
    await act(async () => { await Promise.resolve(); });
    await act(async () => { vi.advanceTimersByTime(2000); });
  }

  it('shows confetti after a new spin', async () => {
    await spinToWinner();
    expect(screen.getByTestId('confetti')).toBeInTheDocument();
  });

  it('renders no confetti after a new spin under reduced motion', async () => {
    setReducedMotion(true);
    await spinToWinner();
    expect(screen.queryByTestId('confetti')).toBeNull();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('unmount before the spin animation ends does not update state (no error)', async () => {
    const onSpin = vi.fn().mockResolvedValue(tasks[0]);
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { unmount } = render(<RouletteModal tasks={tasks} onSpin={onSpin} onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /gira la ruleta/i }));
    await act(async () => { await Promise.resolve(); });
    unmount();
    await act(async () => { vi.advanceTimersByTime(3000); });
    expect(err).not.toHaveBeenCalled();
  });
});
