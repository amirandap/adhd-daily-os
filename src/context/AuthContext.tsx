import { createContext, useContext, useState, useCallback, useEffect, useMemo, useRef, type ReactNode } from 'react';
import type { AuthUser } from '../models/interfaces';
import { authClient } from '../core/services/auth-client';
import { AUTH_EXPIRED_EVENT } from '../core/services/api.service';
import { queryClient } from '../config/queryClient';
import { isEmbedSession } from '../services/embedSession';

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

/**
 * Lectura síncrona del login por PIN guardado. Se resuelve en el primer render
 * (no en un effect post-mount) para que Chichi no vea un frame en blanco antes
 * de que la app decida si está autenticada.
 */
function readStoredLegacyUser(): AuthUser | null {
  if (isEmbedSession()) return null; // el iframe de HA nunca hereda un login guardado
  const stored = localStorage.getItem('authUser');
  const token = localStorage.getItem('authToken');
  if (!stored || !token || !isLegacyTokenUsable(token)) return null;
  try {
    return JSON.parse(stored) as AuthUser;
  } catch {
    return null;
  }
}

interface AuthContextValue {
  user: AuthUser | null;
  betterAuthSession: ReturnType<typeof authClient.useSession>['data'] | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  isSessionLoading: boolean;
  login: (user: AuthUser, token: string) => void;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(readStoredLegacyUser);

  // better-auth session (for parent login via email/password)
  const { data: session, isPending: sessionLoading } = authClient.useSession();

  useEffect(() => {
    // Proactively discard a broken/legacy token. A token that can't be decoded,
    // or a child token predating the July 2026 `sid` change (which the backend
    // now rejects), would otherwise mark us "authenticated", fire the child
    // queries, and 401 — the exact burst seen on fresh browsers. Drop it here
    // so we land on login cleanly instead. `readStoredLegacyUser` ya lo ignoró
    // para el estado inicial; esto solo limpia el localStorage.
    const stored = localStorage.getItem('authUser');
    const token = localStorage.getItem('authToken');
    if (stored && token && !readStoredLegacyUser()) {
      localStorage.removeItem('authUser');
      localStorage.removeItem('authToken');
    }
  }, []);

  const login = useCallback((userData: AuthUser, token: string) => {
    localStorage.setItem('authUser', JSON.stringify(userData));
    localStorage.setItem('authToken', token);
    setUser(userData);
    // Drop any cached data from the previous identity (a stale/anonymous 401
    // error state, or the prior child's data when switching profiles). Without
    // this, queries that already errored before login stay errored and the app
    // shows empty until a manual reload; and switching child would leak the old
    // child's cache. Mounted observers refetch fresh against the new token.
    queryClient.clear();
  }, []);

  // 401 handler. Always drops the legacy PIN token. It ALSO revalidates the
  // better-auth (parent) session against the server: a stale/expired parent
  // cookie that the client still believes in keeps isAuthenticated=true, which
  // re-enables the child queries and 401s again with no self-heal (the exact
  // "browser queda autenticado con cookie muerta" edge case). We sign out ONLY
  // when the server confirms there is no session — a valid parent (e.g. whose
  // org has 0 or >1 active children, a legitimate child-endpoint 401) is NOT
  // logged out. Never sign out on a network error, to avoid nuking a good
  // session on a transient blip. A ref guards against the burst of concurrent
  // 401s firing several redundant revalidations.
  const revalidatingRef = useRef(false);
  const clearLegacyAuth = useCallback(async () => {
    localStorage.removeItem('authUser');
    localStorage.removeItem('authToken');
    setUser(null);
    if (revalidatingRef.current) return;
    revalidatingRef.current = true;
    try {
      const res = await authClient.getSession({ query: { disableCookieCache: true } });
      if (!res.error && !res.data?.user) {
        await authClient.signOut();
      }
    } catch {
      // network/etc — leave the better-auth session as-is
    } finally {
      revalidatingRef.current = false;
    }
    // Drop the signed-out child's cached data so it can't flash on the next login.
    queryClient.clear();
  }, []);

  useEffect(() => {
    const handler = (event: Event) => {
      // Un 401 tardío de un token viejo no debe borrar un login más nuevo:
      // solo actuamos si el token que falló sigue siendo el vigente.
      const failedToken = (event as CustomEvent<{ token?: string | null }>).detail?.token ?? null;
      if (failedToken !== (localStorage.getItem('authToken') ?? null)) return;
      void clearLegacyAuth();
    };
    window.addEventListener(AUTH_EXPIRED_EVENT, handler);
    return () => window.removeEventListener(AUTH_EXPIRED_EVENT, handler);
  }, [clearLegacyAuth]);

  // Otra pestaña cambió de perfil / cerró sesión: el token se lee por request
  // desde localStorage, así que esta pestaña seguiría pidiendo como el nuevo
  // niño con la UI cacheada del anterior. Re-leemos la identidad y limpiamos caché.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== 'authToken' && e.key !== 'authUser' && e.key !== null) return;
      setUser(readStoredLegacyUser());
      queryClient.clear();
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const logout = useCallback(async () => {
    // Explicit user action: unconditionally clear both auth mechanisms.
    localStorage.removeItem('authUser');
    localStorage.removeItem('authToken');
    setUser(null);
    queryClient.clear();
    await authClient.signOut();
  }, []);

  // Embed (token de solo lectura): los queries del timeline se habilitan sin login.
  const isEmbed = isEmbedSession();
  const isAuthenticated = !!(user || session?.user) || isEmbed;
  // `sessionLoading` es el GET /api/auth/get-session de better-auth, o sea el
  // login de PAPÁ. Con un token de PIN válido en localStorage no aporta nada:
  // esperarlo dejaba a Chichi ~300ms en pantalla en blanco y retrasaba el chunk
  // de MVPView. Con `user` ya resuelto seguimos sin bloquear (la sesión del
  // padre sigue cargando en background y actualiza cuando llega).
  const isLoading = sessionLoading && !user && !isEmbed;

  const value = useMemo<AuthContextValue>(() => ({
    user,
    betterAuthSession: session,
    isAuthenticated,
    isLoading,
    isSessionLoading: sessionLoading,
    login,
    logout,
  }), [user, session, isAuthenticated, isLoading, sessionLoading, login, logout]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
