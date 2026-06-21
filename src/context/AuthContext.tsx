import { createContext, useContext, useState, useEffect, type ReactNode } from 'react';
import type { AuthUser } from '../models/interfaces';
import { authClient } from '../core/services/auth-client';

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
  };

  const logout = async () => {
    localStorage.removeItem('authUser');
    localStorage.removeItem('authToken');
    setUser(null);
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
