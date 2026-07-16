import { createContext, useContext, useState, useCallback, useEffect, type ReactNode } from 'react';
import type { AuthUser } from '../models/interfaces';
import { authClient } from '../core/services/auth-client';
import { AUTH_EXPIRED_EVENT } from '../core/services/api.service';

/**
 * Cheap client-side sanity check on a stored PIN JWT. This is NOT signature
 * verification (the browser doesn't have JWT_SECRET) — it only rejects tokens
 * the backend is guaranteed to 401, so we can discard them on startup instead
 * of authenticating with them and triggering the child-query 401 burst.
 * Rejects tokens that: aren't a decodable JWT, are a child token WITHOUT `sid`
 * (minted before the July 2026 revocable-session change — requireChild rejects
 * these), or carry an `exp` already in the past.
 */
function isLegacyTokenUsable(token: string): boolean {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return false;
    const json = atob(parts[1].replace(/-/g, '+').replace(/_/g, '/'));
    const payload = JSON.parse(json) as { childId?: unknown; sid?: unknown; exp?: number };
    // A child token must now carry a server-side session id (`sid`).
    if (payload.childId !== undefined && payload.childId !== null && !payload.sid) return false;
    if (typeof payload.exp === 'number' && Date.now() >= payload.exp * 1000) return false;
    return true;
  } catch {
    return false;
  }
}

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
      // Proactively discard a broken/legacy token BEFORE trusting it. A token
      // that can't be decoded, or a child token predating the July 2026 `sid`
      // change (which the backend now rejects), would otherwise mark us
      // "authenticated", fire the child queries, and 401 — the exact burst seen
      // on fresh browsers. Drop it here so we land on login cleanly instead.
      if (!isLegacyTokenUsable(token)) {
        localStorage.removeItem('authUser');
        localStorage.removeItem('authToken');
        setLegacyLoading(false);
        return;
      }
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
  };

  // Drops the legacy PIN token without touching the better-auth session — a
  // 401 from an expired/invalid child token has nothing to do with a
  // parent's cookie-based session, so it must not sign that out too.
  const clearLegacyAuth = useCallback(() => {
    localStorage.removeItem('authUser');
    localStorage.removeItem('authToken');
    setUser(null);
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
