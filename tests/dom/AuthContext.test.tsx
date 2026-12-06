// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';

const authMock = vi.hoisted(() => ({
  getSession: vi.fn(),
  signOut: vi.fn(),
}));

vi.mock('../../src/core/services/auth-client', () => ({
  authClient: {
    useSession: () => ({ data: null, isPending: false }),
    getSession: authMock.getSession,
    signOut: authMock.signOut,
  },
}));

import { AuthProvider, useAuth } from '../../src/context/AuthContext';
import { AUTH_EXPIRED_EVENT } from '../../src/core/services/api.service';
import { queryClient } from '../../src/config/queryClient';
import type { AuthUser } from '../../src/models/interfaces';

function jwt(payload: object): string {
  const b64 = (o: object) => btoa(JSON.stringify(o)).replace(/=+$/, '');
  return `${b64({ alg: 'HS256' })}.${b64(payload)}.sig`;
}
const TOKEN_A = jwt({ childId: 2, sid: 'a' });
const TOKEN_B = jwt({ childId: 3, sid: 'b' });
const USER_A = { id: '2', name: 'Chichi' } as unknown as AuthUser;
const USER_B = { id: '3', name: 'Otro' } as unknown as AuthUser;

const wrapper = ({ children }: { children: ReactNode }) => <AuthProvider>{children}</AuthProvider>;

function storeLogin(user: AuthUser, token: string) {
  localStorage.setItem('authUser', JSON.stringify(user));
  localStorage.setItem('authToken', token);
}
function expire(token: string | null) {
  window.dispatchEvent(new CustomEvent(AUTH_EXPIRED_EVENT, { detail: { token } }));
}

describe('AuthContext', () => {
  let clearSpy: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    localStorage.clear();
    clearSpy = vi.spyOn(queryClient, 'clear').mockImplementation(() => {});
    authMock.getSession.mockReset().mockResolvedValue({ error: null, data: { user: { id: 'p' } } });
    authMock.signOut.mockReset().mockResolvedValue(undefined);
  });

  it('starts authenticated from a valid stored PIN token', () => {
    storeLogin(USER_A, TOKEN_A);
    const { result } = renderHook(() => useAuth(), { wrapper });
    expect(result.current.isAuthenticated).toBe(true);
    expect(result.current.user).toEqual(USER_A);
  });

  it('discards a stored child token without sid on startup', () => {
    storeLogin(USER_A, jwt({ childId: 2 }));
    const { result } = renderHook(() => useAuth(), { wrapper });
    expect(result.current.user).toBeNull();
    expect(localStorage.getItem('authToken')).toBeNull();
  });

  it('AUTH_EXPIRED_EVENT with a stale token (differs from current) is ignored', async () => {
    storeLogin(USER_B, TOKEN_B);
    const { result } = renderHook(() => useAuth(), { wrapper });
    act(() => expire(TOKEN_A));
    await act(async () => { await Promise.resolve(); });
    expect(result.current.user).toEqual(USER_B);
    expect(localStorage.getItem('authToken')).toBe(TOKEN_B);
    expect(clearSpy).not.toHaveBeenCalled();
    expect(authMock.getSession).not.toHaveBeenCalled();
  });

  it('AUTH_EXPIRED_EVENT with the current token logs out and clears the cache', async () => {
    storeLogin(USER_A, TOKEN_A);
    const { result } = renderHook(() => useAuth(), { wrapper });
    act(() => expire(TOKEN_A));
    await waitFor(() => expect(clearSpy).toHaveBeenCalledTimes(1));
    expect(result.current.user).toBeNull();
    expect(localStorage.getItem('authToken')).toBeNull();
    expect(localStorage.getItem('authUser')).toBeNull();
    // parent session is still valid on the server -> no better-auth signOut
    expect(authMock.signOut).not.toHaveBeenCalled();
  });

  it('signs out of better-auth only when the server confirms there is no session', async () => {
    authMock.getSession.mockResolvedValue({ error: null, data: null });
    storeLogin(USER_A, TOKEN_A);
    renderHook(() => useAuth(), { wrapper });
    act(() => expire(TOKEN_A));
    await waitFor(() => expect(authMock.signOut).toHaveBeenCalledTimes(1));
  });

  it('does not sign out on a network error while revalidating', async () => {
    authMock.getSession.mockRejectedValue(new Error('offline'));
    storeLogin(USER_A, TOKEN_A);
    renderHook(() => useAuth(), { wrapper });
    act(() => expire(TOKEN_A));
    await waitFor(() => expect(clearSpy).toHaveBeenCalled());
    expect(authMock.signOut).not.toHaveBeenCalled();
  });

  it('a burst of expiry events triggers a single revalidation', async () => {
    storeLogin(USER_A, TOKEN_A);
    renderHook(() => useAuth(), { wrapper });
    act(() => { expire(TOKEN_A); expire(TOKEN_A); expire(TOKEN_A); });
    await waitFor(() => expect(clearSpy).toHaveBeenCalled());
    expect(authMock.getSession).toHaveBeenCalledTimes(1);
  });

  it('storage event on authToken re-reads the user and clears the cache', () => {
    storeLogin(USER_A, TOKEN_A);
    const { result } = renderHook(() => useAuth(), { wrapper });
    expect(result.current.user).toEqual(USER_A);

    // another tab switched profile
    storeLogin(USER_B, TOKEN_B);
    act(() => { window.dispatchEvent(new StorageEvent('storage', { key: 'authToken' })); });
    expect(result.current.user).toEqual(USER_B);
    expect(clearSpy).toHaveBeenCalledTimes(1);

    // another tab logged out
    localStorage.clear();
    act(() => { window.dispatchEvent(new StorageEvent('storage', { key: 'authUser' })); });
    expect(result.current.user).toBeNull();
    expect(clearSpy).toHaveBeenCalledTimes(2);
  });

  it('storage events for unrelated keys are ignored', () => {
    storeLogin(USER_A, TOKEN_A);
    renderHook(() => useAuth(), { wrapper });
    act(() => { window.dispatchEvent(new StorageEvent('storage', { key: 'theme' })); });
    expect(clearSpy).not.toHaveBeenCalled();
  });

  it('login stores credentials and clears the cache', () => {
    const { result } = renderHook(() => useAuth(), { wrapper });
    act(() => result.current.login(USER_A, TOKEN_A));
    expect(result.current.user).toEqual(USER_A);
    expect(localStorage.getItem('authToken')).toBe(TOKEN_A);
    expect(clearSpy).toHaveBeenCalledTimes(1);
  });

  it('logout clears storage, state and cache, and signs out', async () => {
    storeLogin(USER_A, TOKEN_A);
    const { result } = renderHook(() => useAuth(), { wrapper });
    await act(async () => { await result.current.logout(); });
    expect(result.current.user).toBeNull();
    expect(localStorage.getItem('authToken')).toBeNull();
    expect(clearSpy).toHaveBeenCalledTimes(1);
    expect(authMock.signOut).toHaveBeenCalledTimes(1);
  });

  it('removes its window listeners on unmount', async () => {
    storeLogin(USER_A, TOKEN_A);
    const { unmount } = renderHook(() => useAuth(), { wrapper });
    unmount();
    act(() => expire(TOKEN_A));
    window.dispatchEvent(new StorageEvent('storage', { key: 'authToken' }));
    await Promise.resolve();
    expect(clearSpy).not.toHaveBeenCalled();
  });
});
