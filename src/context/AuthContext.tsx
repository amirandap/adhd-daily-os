import { createContext, useContext, useState, useCallback, useEffect, type ReactNode } from 'react';
import type { AuthUser } from '../models/interfaces';
import { authClient } from '../core/services/auth-client';
import { AUTH_EXPIRED_EVENT } from '../core/services/api.service';
import { queryClient } from '../config/queryClient';

interface AuthContextValue {
  user: AuthUser | null;
  betterAuthSession: ReturnType<typeof authClient.useSession>['data'] | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  login: (user: AuthUser, token: string) => void;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [legacyLoading, setLegacyLoading] = useState(true);

  // better-auth session (for parent login via email/password)
  const { data: session, isPending: sessionLoading } = authClient.useSession();

  useEffect(() => {
    // Also check for legacy PIN-based auth from localStorage
    const stored = localStorage.getItem('authUser');
    const token = localStorage.getItem('authToken');
    if (stored && token) {
      try {
        setUser(JSON.parse(stored));
      } catch {
        localStorage.removeItem('authUser');
        localStorage.removeItem('authToken');
      }
    }
    setLegacyLoading(false);
  }, []);

  const login = (userData: AuthUser, token: string) => {
    localStorage.setItem('authUser', JSON.stringify(userData));
    localStorage.setItem('authToken', token);
    setUser(userData);
    // Drop any cached data from the previous identity (a stale/anonymous 401
    // error state, or the prior child's data when switching profiles). Without
    // this, queries that already errored before login stay errored and the app
    // shows empty until a manual reload; and switching child would leak the old
    // child's cache. Mounted observers refetch fresh against the new token.
    queryClient.clear();
  };

  // Drops the legacy PIN token without touching the better-auth session — a
  // 401 from an expired/invalid child token has nothing to do with a
  // parent's cookie-based session, so it must not sign that out too.
  const clearLegacyAuth = useCallback(() => {
    localStorage.removeItem('authUser');
    localStorage.removeItem('authToken');
    setUser(null);
    // Drop the signed-out child's cached data so it can't flash on the next login.
    queryClient.clear();
  }, []);

  useEffect(() => {
    window.addEventListener(AUTH_EXPIRED_EVENT, clearLegacyAuth);
    return () => window.removeEventListener(AUTH_EXPIRED_EVENT, clearLegacyAuth);
  }, [clearLegacyAuth]);

  const logout = async () => {
    clearLegacyAuth();
    // Also sign out from better-auth
    await authClient.signOut();
  };

  const isAuthenticated = !!(user || session?.user);
  const isLoading = legacyLoading || sessionLoading;

  return (
    <AuthContext.Provider value={{
      user,
      betterAuthSession: session,
      isAuthenticated,
      isLoading,
      login,
      logout,
    }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
