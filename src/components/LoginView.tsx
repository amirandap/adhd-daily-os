import { useState, useEffect } from 'react';
import { useNavigate, useSearchParams, Link } from 'react-router-dom';
import { authClient } from '../core/services/auth-client';
import { AuthRepository } from '../core/services/api.service';
import { useAuth } from '../context/AuthContext';
import { LAST_FAMILY_SLUG_KEY } from '../context/FamilyContext';
import type { AuthUser } from '../models/interfaces';
import { Logger } from '../utils/logger';
import { Button } from './ui';
import { safeReturnTo } from '../utils/returnTo';

const PIN_LENGTH = 4;
/** Espera máxima a que la sesión del padre se refleje en la app tras iniciar sesión. */
const SESSION_WAIT_MS = 5000;

export function LoginView() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const familySlug =
    searchParams.get('familySlug') ??
    localStorage.getItem(LAST_FAMILY_SLUG_KEY) ??
    undefined;
  // Destino tras entrar: la URL que se pidió (returnTo, solo rutas internas) o `/`, que decide por perfil
  // (padre → /admin, niño → su vista). Sin una URL concreta el admin sigue siendo el destino por defecto del padre.
  const returnTo = safeReturnTo(searchParams.get('returnTo'));
  const destination = returnTo ?? '/';
  const { login, isAuthenticated } = useAuth();
  const [awaitingSession, setAwaitingSession] = useState(false);
  const [mode, setMode] = useState<'parent' | 'child'>('parent');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  // Child PIN login
  const [childUsers, setChildUsers] = useState<AuthUser[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [selectedUser, setSelectedUser] = useState<AuthUser | null>(null);
  const [pin, setPin] = useState('');

  useEffect(() => {
    if (mode !== 'child') return;
    setLoadingUsers(true);
    setError('');
    AuthRepository.getUsers(familySlug)
      .then(users => setChildUsers(users.filter(u => u.role === 'child')))
      .catch(err => {
        Logger.error('Failed to load child-auth users', err);
        setError('No se pudo cargar la lista de niños');
      })
      .finally(() => setLoadingUsers(false));
  }, [mode, familySlug]);

  // El login de padre termina cuando `useSession` ya refleja la sesión: navegar antes mostraría la ruta
  // pedida sin sesión (y rebotaría de vuelta aquí). Tope de espera para no dejar la pantalla colgada.
  useEffect(() => {
    if (!awaitingSession) return;
    if (isAuthenticated) {
      navigate(destination, { replace: true });
      return;
    }
    const timer = window.setTimeout(() => {
      setAwaitingSession(false);
      setIsLoading(false);
      setError('No se pudo confirmar la sesión. Inténtalo de nuevo.');
    }, SESSION_WAIT_MS);
    return () => window.clearTimeout(timer);
  }, [awaitingSession, isAuthenticated, destination, navigate]);

  const submitPin = async (fullPin: string, userId: number) => {
    setIsLoading(true);
    setError('');
    try {
      const { token, user } = await AuthRepository.login(userId, fullPin);
      login(user, token);
      navigate(destination, { replace: true });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'PIN incorrecto');
      setPin('');
    } finally {
      setIsLoading(false);
    }
  };

  const handlePinDigit = (digit: string) => {
    if (!selectedUser || isLoading || pin.length >= PIN_LENGTH) return;
    const next = pin + digit;
    setPin(next);
    if (next.length === PIN_LENGTH) {
      void submitPin(next, selectedUser.id);
    }
  };

  const handlePinBackspace = () => setPin(p => p.slice(0, -1));

  const handleSelectUser = (user: AuthUser) => {
    setSelectedUser(user);
    setPin('');
    setError('');
  };

  const handleParentLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setError('');
    try {
      const { error: signInError } = await authClient.signIn.email({
        email,
        password,
      });
      if (signInError) throw new Error(signInError.message || 'Credenciales incorrectas');

      // Refresca la sesión; la navegación la hace el effect cuando `useAuth` ya la ve.
      await authClient.getSession();
      setAwaitingSession(true);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Error al iniciar sesión');
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-dvh bg-slate-100 flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-sm bg-white rounded-3xl p-6 shadow-lg">
        <div className="text-center mb-6">
          <div className="text-5xl mb-2">🌟</div>
          <h1 className="text-2xl font-bold text-gray-800">ChichiRutinas</h1>
        </div>

        {/* Mode selector */}
        <div className="flex bg-gray-100 rounded-2xl p-1 mb-6 gap-1">
          <button
            type="button"
            aria-pressed={mode === 'parent'}
            onClick={() => { setMode('parent'); setError(''); }}
            className={`flex-1 py-2 rounded-xl text-sm font-semibold transition-all ${
              mode === 'parent' ? 'bg-white shadow-sm text-indigo-700' : 'text-gray-500'
            }`}
          >
            👑 Padre/Madre
          </button>
          <button
            type="button"
            aria-pressed={mode === 'child'}
            onClick={() => { setMode('child'); setError(''); }}
            className={`flex-1 py-2 rounded-xl text-sm font-semibold transition-all ${
              mode === 'child' ? 'bg-white shadow-sm text-indigo-700' : 'text-gray-500'
            }`}
          >
            🌟 Niño
          </button>
        </div>

        {error && (
          <div role="alert" className="bg-red-50 text-red-600 rounded-xl py-2 px-4 mb-4 text-sm">
            ⚠️ {error}
          </div>
        )}

        {mode === 'parent' ? (
          <form onSubmit={handleParentLogin} className="space-y-4">
            <div>
              <label htmlFor="login-email" className="text-sm font-medium text-gray-700 mb-1 block">Email</label>
              <input
                id="login-email"
                name="email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={e => setEmail(e.target.value)}
                placeholder="tu@email.com"
                className="w-full border border-gray-200 rounded-xl px-4 py-3 text-sm focus:outline-hidden focus:ring-2 focus:ring-indigo-400"
              />
            </div>
            <div>
              <label htmlFor="login-password" className="text-sm font-medium text-gray-700 mb-1 block">Contraseña</label>
              <input
                id="login-password"
                name="password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={e => setPassword(e.target.value)}
                placeholder="Tu contraseña"
                className="w-full border border-gray-200 rounded-xl px-4 py-3 text-sm focus:outline-hidden focus:ring-2 focus:ring-indigo-400"
              />
            </div>
            <Button type="submit" size="lg" fullWidth loading={isLoading}>
              {isLoading ? 'Entrando...' : 'Iniciar sesión'}
            </Button>
          </form>
        ) : !selectedUser ? (
          <div className="space-y-3">
            {loadingUsers && (
              <p role="status" aria-live="polite" className="text-center text-sm text-gray-600 py-6">Cargando...</p>
            )}
            {!loadingUsers && childUsers.length === 0 && !error && (
              <p className="text-center text-sm text-gray-600 py-6">
                No hay niños configurados todavía. Pídele a papá/mamá que te cree un acceso.
              </p>
            )}
            <div className="grid grid-cols-3 gap-3">
              {childUsers.map(user => (
                <button
                  key={user.id}
                  type="button"
                  onClick={() => handleSelectUser(user)}
                  className="flex flex-col items-center gap-1 p-3 rounded-2xl border border-gray-200 hover:border-indigo-400 hover:bg-indigo-50 transition-all active:scale-95"
                >
                  <span className="text-3xl" aria-hidden="true">{user.avatarEmoji || '🧒'}</span>
                  <span className="text-xs font-semibold text-gray-700 truncate w-full text-center">{user.name}</span>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <Button variant="ghost" size="sm" className="text-indigo-700" onClick={() => { setSelectedUser(null); setPin(''); setError(''); }}>
              ← Elegir otro
            </Button>

            <div className="flex flex-col items-center gap-2">
              <span className="text-4xl" aria-hidden="true">{selectedUser.avatarEmoji || '🧒'}</span>
              <span className="font-bold text-gray-800">{selectedUser.name}</span>
              <span id="pin-instructions" className="text-xs text-gray-600">Ingresa tu PIN</span>
            </div>

            <div className="flex justify-center gap-3">
              {Array.from({ length: PIN_LENGTH }).map((_, i) => (
                <div
                  key={i}
                  aria-hidden="true"
                  className={`w-4 h-4 rounded-full border-2 border-indigo-400 ${i < pin.length ? 'bg-indigo-600' : 'bg-white'}`}
                />
              ))}
              <span className="sr-only" role="status" aria-live="polite">
                {pin.length} de {PIN_LENGTH} dígitos
              </span>
            </div>

            <div className="grid grid-cols-3 gap-3" role="group" aria-labelledby="pin-instructions">
              {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map(digit => (
                <button
                  key={digit}
                  type="button"
                  onClick={() => handlePinDigit(digit)}
                  disabled={isLoading}
                  className="py-4 rounded-2xl bg-gray-100 hover:bg-gray-200 text-lg font-bold text-gray-700 transition-all active:scale-95 disabled:opacity-50"
                >
                  {digit}
                </button>
              ))}
              <div />
              <button
                type="button"
                onClick={() => handlePinDigit('0')}
                disabled={isLoading}
                className="py-4 rounded-2xl bg-gray-100 hover:bg-gray-200 text-lg font-bold text-gray-700 transition-all active:scale-95 disabled:opacity-50"
              >
                0
              </button>
              <button
                type="button"
                onClick={handlePinBackspace}
                disabled={isLoading}
                aria-label="Borrar último dígito"
                className="py-4 rounded-2xl bg-gray-100 hover:bg-gray-200 text-lg font-bold text-gray-700 transition-all active:scale-95 disabled:opacity-50"
              >
                ⌫
              </button>
            </div>

            {isLoading && <p role="status" aria-live="polite" className="text-center text-sm text-gray-600">Entrando...</p>}
          </div>
        )}

        <p className="text-center text-sm text-gray-500 mt-6">
          ¿Primera vez?{' '}
          <Link to="/signup" className="text-indigo-700 font-semibold hover:underline">
            Crear cuenta
          </Link>
        </p>
      </div>
    </div>
  );
}

export default LoginView;
