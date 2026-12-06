// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';

vi.mock('../../src/hooks/queries/useConsistency', () => ({
  useTaskConsistency: () => ({ data: undefined }),
}));

import { DifficultyFeedbackModal } from '../../src/components/DifficultyFeedbackModal';

function setup(props: Partial<React.ComponentProps<typeof DifficultyFeedbackModal>> = {}) {
  const onFeedbackSelect = vi.fn();
  const onCancel = vi.fn();
  const utils = render(
    <DifficultyFeedbackModal isOpen onFeedbackSelect={onFeedbackSelect} onCancel={onCancel} taskId="t1" {...props} />,
  );
  return { onFeedbackSelect, onCancel, ...utils };
}

describe('DifficultyFeedbackModal', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  it('is a labelled dialog and every emoji button has an aria-label', () => {
    setup();
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(dialog).toHaveAccessibleName('¿Cómo te fue?');
    for (const label of ['Muy difícil', 'Más o menos', 'Fácil']) {
      expect(screen.getByRole('button', { name: label })).toBeInTheDocument();
    }
  });

  it('two rapid taps fire onFeedbackSelect exactly once, after 300ms, with the first choice', () => {
    const { onFeedbackSelect } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Fácil' }));
    fireEvent.click(screen.getByRole('button', { name: 'Muy difícil' }));
    act(() => { vi.advanceTimersByTime(299); });
    expect(onFeedbackSelect).not.toHaveBeenCalled();
    act(() => { vi.advanceTimersByTime(1); });
    act(() => { vi.advanceTimersByTime(2000); });
    expect(onFeedbackSelect).toHaveBeenCalledTimes(1);
    expect(onFeedbackSelect).toHaveBeenCalledWith('happy');
  });

  it('disables the emoji buttons after the first selection', () => {
    setup();
    fireEvent.click(screen.getByRole('button', { name: 'Más o menos' }));
    for (const label of ['Muy difícil', 'Más o menos', 'Fácil']) {
      expect(screen.getByRole('button', { name: label })).toBeDisabled();
    }
    expect(screen.getByRole('button', { name: 'Más o menos' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('cancel within 300ms means the callback never fires', () => {
    const { onFeedbackSelect, onCancel } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Fácil' }));
    act(() => { vi.advanceTimersByTime(100); });
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar sin responder' }));
    act(() => { vi.advanceTimersByTime(5000); });
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onFeedbackSelect).not.toHaveBeenCalled();
  });

  it('Escape cancels a pending selection too', () => {
    const { onFeedbackSelect, onCancel } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Fácil' }));
    fireEvent.keyDown(document, { key: 'Escape' });
    act(() => { vi.advanceTimersByTime(5000); });
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onFeedbackSelect).not.toHaveBeenCalled();
  });

  it('unmount clears the pending timer', () => {
    const { onFeedbackSelect, unmount } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Fácil' }));
    unmount();
    act(() => { vi.advanceTimersByTime(5000); });
    expect(onFeedbackSelect).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('closing the modal (isOpen=false) clears the timer and unlocks for the next open', () => {
    const { onFeedbackSelect, rerender } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Fácil' }));
    rerender(<DifficultyFeedbackModal isOpen={false} onFeedbackSelect={onFeedbackSelect} onCancel={vi.fn()} />);
    act(() => { vi.advanceTimersByTime(5000); });
    expect(onFeedbackSelect).not.toHaveBeenCalled();

    rerender(<DifficultyFeedbackModal isOpen onFeedbackSelect={onFeedbackSelect} onCancel={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Muy difícil' }));
    act(() => { vi.advanceTimersByTime(300); });
    expect(onFeedbackSelect).toHaveBeenCalledWith('angry');
  });
});
