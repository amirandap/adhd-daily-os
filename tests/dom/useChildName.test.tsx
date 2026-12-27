// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import { renderHook } from '@testing-library/react';

const state = vi.hoisted(() => ({
  session: null as object | null,
  childName: null as string | null,
  enabled: undefined as boolean | undefined,
}));

vi.mock('../../src/context/AuthContext', () => ({
  useAuth: () => ({ betterAuthSession: state.session }),
}));
vi.mock('../../src/hooks/queries/useOnboarding', () => ({
  useOnboardingStatus: (enabled: boolean) => {
    state.enabled = enabled;
    return { data: enabled ? { childName: state.childName } : undefined };
  },
}));

import { useChildName } from '../../src/hooks/useChildName';

describe('useChildName', () => {
  it('returns the child name for a signed-in parent', () => {
    state.session = { user: {} };
    state.childName = 'Sofía';
    expect(renderHook(() => useChildName()).result.current).toBe('Sofía');
  });

  it('does not call the parent-only endpoint without a parent session', () => {
    state.session = null;
    const { result } = renderHook(() => useChildName());
    expect(state.enabled).toBe(false);
    expect(result.current).toBe('tu peque');
  });

  it('falls back to a neutral name while there is no child', () => {
    state.session = { user: {} };
    state.childName = null;
    expect(renderHook(() => useChildName()).result.current).toBe('tu peque');
  });
});
