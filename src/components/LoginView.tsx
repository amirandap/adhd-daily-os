import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { authClient } from '../core/services/auth-client';

export function LoginView() {
  const navigate = useNavigate();
  const [mode, setMode] = useState<'parent' | 'child'>('parent');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [slug, setSlug] = useState('');
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);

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

      // Get session to find org slug
      await authClient.getSession();
      // If user has an active organization, go to that slug
      navigate('/');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Error al iniciar sesión');
    } finally {
      setIsLoading(false);
    }
  };

  const handleChildAccess = (e: React.FormEvent) => {
    e.preventDefault();
    if (!slug.trim()) return;
    navigate(`/${slug.trim().toLowerCase()}`);
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-violet-500 via-purple-500 to-blue-500 flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-sm bg-white rounded-3xl p-6 shadow-2xl">
        <div className="text-center mb-6">
          <div className="text-5xl mb-2">🌟</div>
          <h1 className="text-2xl font-bold text-gray-800">ChichiRutinas</h1>
        </div>

        {/* Mode selector */}
        <div className="flex bg-gray-100 rounded-2xl p-1 mb-6 gap-1">
          <button
            onClick={() => { setMode('parent'); setError(''); }}
            className={`flex-1 py-2 rounded-xl text-sm font-semibold transition-all ${
              mode === 'parent' ? 'bg-white shadow text-purple-700' : 'text-gray-500'
            }`}
          >
            👑 Padre/Madre
          </button>
          <button
            onClick={() => { setMode('child'); setError(''); }}
            className={`flex-1 py-2 rounded-xl text-sm font-semibold transition-all ${
              mode === 'child' ? 'bg-white shadow text-purple-700' : 'text-gray-500'
            }`}
          >
            🌟 Niño
          </button>
        </div>

        {error && (
          <div className="bg-red-50 text-red-600 rounded-xl py-2 px-4 mb-4 text-sm">
            {error}
          </div>
        )}

        {mode === 'parent' ? (
          <form onSubmit={handleParentLogin} className="space-y-4">
            <div>
              <label className="text-sm font-medium text-gray-700 mb-1 block">Email</label>
              <input
                type="email"
                value={email}
                onChange={e => setEmail(e.target.value)}
                placeholder="tu@email.com"
                className="w-full border border-gray-200 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-purple-400"
              />
            </div>
            <div>
              <label className="text-sm font-medium text-gray-700 mb-1 block">Contraseña</label>
              <input
                type="password"
                value={password}
                onChange={e => setPassword(e.target.value)}
                placeholder="Tu contraseña"
                className="w-full border border-gray-200 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-purple-400"
              />
            </div>
            <button
              type="submit"
              disabled={isLoading}
              className="w-full bg-purple-500 hover:bg-purple-600 text-white font-bold py-3 rounded-2xl transition-all active:scale-95 disabled:opacity-50"
            >
              {isLoading ? '⏳ Entrando...' : 'Iniciar sesión'}
            </button>
          </form>
        ) : (
          <form onSubmit={handleChildAccess} className="space-y-4">
            <div>
              <label className="text-sm font-medium text-gray-700 mb-1 block">URL de tu familia</label>
              <div className="flex items-center border border-gray-200 rounded-xl overflow-hidden focus-within:ring-2 focus-within:ring-purple-400">
                <span className="px-3 py-3 text-sm text-gray-400 bg-gray-50 border-r border-gray-200">/</span>
                <input
                  type="text"
                  value={slug}
                  onChange={e => setSlug(e.target.value)}
                  placeholder="mi-familia"
                  className="flex-1 px-3 py-3 text-sm focus:outline-none"
                />
              </div>
              <p className="text-xs text-gray-400 mt-1">Ejemplo: app.example.com/chichi</p>
            </div>
            <button
              type="submit"
              className="w-full bg-purple-500 hover:bg-purple-600 text-white font-bold py-3 rounded-2xl transition-all active:scale-95"
            >
              Ir a mi familia →
            </button>
          </form>
        )}

        <p className="text-center text-sm text-gray-500 mt-6">
          ¿Primera vez?{' '}
          <Link to="/signup" className="text-purple-600 font-semibold hover:underline">
            Crear cuenta
          </Link>
        </p>
      </div>
    </div>
  );
}

export default LoginView;
