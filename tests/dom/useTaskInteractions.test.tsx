// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';

vi.mock('../../src/utils/sounds', () => ({
  soundPlayer: {
    playError: vi.fn(),
    playCoinsEarned: vi.fn(),
    playTaskComplete: vi.fn(),
  },
}));
vi.mock('../../src/utils/logger', () => ({
  Logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));
vi.mock('../../src/services/task-activation.service', () => ({
  TaskActivationService: { canCompleteTask: () => true },
}));

import { useTaskInteractions } from '../../src/hooks/mvp/useTaskInteractions';
import { mutationErrorToast } from '../../src/services/mutationErrorToast.service';
import { ApiError } from '../../src/services/apiFetch';

const task = { id: 't1', name: 'Cepillarse', coins: 5, taskTypeId: 'rutinas' };

interface Opts {
  completed?: boolean;
  pendingTaskId?: string | null;
  roulette?: { taskId: string; completedAt?: string | null; multiplier?: number } | null;
  roulettePending?: boolean;
  complete?: ReturnType<typeof vi.fn>;
  uncomplete?: ReturnType<typeof vi.fn>;
}

function setup(o: Opts = {}) {
  const ui = {
    pendingTaskId: o.pendingTaskId === undefined ? 't1' : o.pendingTaskId,
    showFeedbackModal: false,
    setPendingTaskId: vi.fn(),
    setShowFeedbackModal: vi.fn(),
    setCelebrationPhrase: vi.fn(),
    setShowCelebration: vi.fn(),
  };
  const completeTaskAction = o.complete ?? vi.fn().mockResolvedValue({});
  const uncompleteTaskAction = o.uncomplete ?? vi.fn().mockResolvedValue(undefined);
  const mutateAsync = vi.fn().mockResolvedValue({});
  const hook = renderHook(() =>
    useTaskInteractions({
      ui: ui as never,
      taskState: { loading: false, todayProgress: { t1: { completed: !!o.completed } } } as never,
      getTaskById: (() => task) as never,
      completeTaskAction: completeTaskAction as never,
      uncompleteTaskAction: uncompleteTaskAction as never,
      reorderTasks: vi.fn() as never,
      updateTaskCategoryMutation: { mutate: vi.fn() } as never,
      rouletteState: (o.roulette ?? null) as never,
      completeRouletteMutation: { isPending: !!o.roulettePending, mutateAsync } as never,
      rutinaTasks: [],
      incentivoTasksWithStatus: [],
    }),
  );
  return { ui, completeTaskAction, uncompleteTaskAction, mutateAsync, ...hook };
}

describe('useTaskInteractions in-flight guards', () => {
  let notify: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    notify = vi.spyOn(mutationErrorToast, 'notify').mockImplementation(() => {});
  });

  it('two rapid uncompletes call the mutation once', async () => {
    let resolve!: () => void;
    const uncomplete = vi.fn(() => new Promise<void>(r => { resolve = r; }));
    const { result } = setup({ completed: true, uncomplete });
    let ps: Promise<void>[] = [];
    act(() => {
      ps = [result.current.handleUncompleteTask('t1'), result.current.handleUncompleteTask('t1')];
    });
    expect(uncomplete).toHaveBeenCalledTimes(1);
    await act(async () => { resolve(); await Promise.all(ps); });
    // lock released afterwards
    await act(async () => {
      const p = result.current.handleUncompleteTask('t1');
      resolve();
      await p;
    });
    expect(uncomplete).toHaveBeenCalledTimes(2);
  });

  it('a click while an uncomplete is in flight is ignored', async () => {
    let resolve!: () => void;
    const uncomplete = vi.fn(() => new Promise<void>(r => { resolve = r; }));
    const { result } = setup({ completed: true, uncomplete });
    let p!: Promise<void>;
    act(() => { p = result.current.handleUncompleteTask('t1'); });
    act(() => { result.current.handleTaskClick('t1'); });
    expect(uncomplete).toHaveBeenCalledTimes(1);
    await act(async () => { resolve(); await p; });
  });

  it('two rapid completes call the mutation once', async () => {
    let resolve!: (v: object) => void;
    const complete = vi.fn(() => new Promise<object>(r => { resolve = r; }));
    const { result } = setup({ complete });
    let ps: Promise<void>[] = [];
    act(() => {
      ps = [result.current.handleFeedbackSelect('happy'), result.current.handleFeedbackSelect('happy')];
    });
    expect(complete).toHaveBeenCalledTimes(1);
    await act(async () => { resolve({}); await Promise.all(ps); });
    expect(complete).toHaveBeenCalledTimes(1);
  });

  it('releases the in-flight lock when completing fails', async () => {
    const complete = vi.fn().mockRejectedValue(new Error('net'));
    const { result } = setup({ complete });
    await act(async () => { await result.current.handleFeedbackSelect('happy'); });
    await act(async () => { await result.current.handleFeedbackSelect('happy'); });
    expect(complete).toHaveBeenCalledTimes(2);
    expect(notify).toHaveBeenCalledTimes(2);
  });

  it('roulette bonus branch is ignored while its mutation is pending', async () => {
    const { result, mutateAsync, completeTaskAction, ui } = setup({
      roulette: { taskId: 't1', completedAt: null },
      roulettePending: true,
    });
    await act(async () => { await result.current.handleFeedbackSelect('happy'); });
    expect(mutateAsync).not.toHaveBeenCalled();
    expect(completeTaskAction).not.toHaveBeenCalled();
    expect(ui.setShowCelebration).not.toHaveBeenCalled();
  });

  it('roulette bonus completes through the roulette mutation (not the normal one)', async () => {
    const { result, mutateAsync, completeTaskAction, ui } = setup({
      roulette: { taskId: 't1', completedAt: null, multiplier: 3 },
    });
    await act(async () => { await result.current.handleFeedbackSelect('neutral'); });
    expect(mutateAsync).toHaveBeenCalledWith(expect.objectContaining({ taskId: 't1', difficultyFeedback: 'neutral' }));
    expect(completeTaskAction).not.toHaveBeenCalled();
    expect(ui.setShowCelebration).toHaveBeenCalledWith(true);
  });

  it('a click on the roulette task is ignored while its mutation is pending', () => {
    const { result, ui } = setup({ roulette: { taskId: 't1' }, roulettePending: true });
    act(() => { result.current.handleTaskClick('t1'); });
    expect(ui.setShowFeedbackModal).not.toHaveBeenCalled();
  });

  it('ApiError 409 on complete is silent', async () => {
    const complete = vi.fn().mockRejectedValue(new ApiError('ya completada', { status: 409 }));
    const alertSpy = vi.spyOn(window, 'alert').mockImplementation(() => {});
    const { result, ui } = setup({ complete });
    await act(async () => { await result.current.handleFeedbackSelect('happy'); });
    expect(notify).not.toHaveBeenCalled();
    expect(alertSpy).not.toHaveBeenCalled();
    expect(ui.setShowCelebration).not.toHaveBeenCalled();
  });

  it('ApiError 409 from the roulette mutation is silent too', async () => {
    const { result, mutateAsync } = setup({ roulette: { taskId: 't1', completedAt: null } });
    mutateAsync.mockRejectedValue(new ApiError('ya', { status: 409 }));
    await act(async () => { await result.current.handleFeedbackSelect('happy'); });
    expect(notify).not.toHaveBeenCalled();
  });

  it('non-409 errors DO notify', async () => {
    const complete = vi.fn().mockRejectedValue(new ApiError('boom', { status: 500 }));
    const { result } = setup({ complete });
    await act(async () => { await result.current.handleFeedbackSelect('happy'); });
    expect(notify).toHaveBeenCalledTimes(1);
  });
});
