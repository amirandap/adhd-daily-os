import { useState } from 'react';
import { motion } from 'framer-motion';
import { authClient } from '../../core/services/auth-client';
import { AUTH_EXPIRED_EVENT } from '../../core/services/api.service';
import type { ProfileParent } from '../../core/services/api.service';
import { Logger } from '../../utils/logger';

type Props = {
  parent: ProfileParent;
  onBack: () => void;
};

/**
 * Inline password step for switching to ANOTHER parent. Parents are independent
 * better-auth accounts, so this is a real credentialed sign-in — not an
 * instant Netflix-style hop. On success we clear any child token (via the
 * auth-expired event AuthContext listens to) and hard-reload home so the new
 * cookie session is picked up cleanly everywhere.
 */
export function ParentPasswordPrompt({ parent, onBack }: Props) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const { error: signInError } = await authClient.signIn.email({
        email: parent.email,
        password,
      });
      if (signInError) throw new Error(signInError.message || 'Contraseña incorrecta');

      // Drop any active child token so the app shows the parent, then reload
      // so better-auth's session store is fresh.
      window.dispatchEvent(new Event(AUTH_EXPIRED_EVENT));
      window.location.assign('/');
    } catch (err) {
      Logger.error('Parent switch sign-in failed', err);
      setError(err instanceof Error ? err.message : 'No se pudo iniciar sesión');
      setLoading(false);
    }
  };

  const initial = parent.name.trim().charAt(0).toUpperCase() || '?';

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.95 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.95 }}
      className="bg-white rounded-3xl p-6 w-full max-w-xs shadow-2xl"
      onClick={(e) => e.stopPropagation()}
    >
      <div className="flex flex-col items-center gap-2 mb-4">
        <div className="w-20 h-20 rounded-3xl overflow-hidden bg-linear-to-br from-indigo-400 to-purple-500 flex items-center justify-center shadow-lg">
          {parent.image ? (
            <img src={parent.image} alt={parent.name} className="w-full h-full object-cover" />
          ) : (
            <span className="text-3xl font-black text-white">{initial}</span>
          )}
        </div>
        <div className="font-bold text-gray-800">{parent.name}</div>
        <div className="text-xs text-gray-400">Ingresa tu contraseña</div>
      </div>

      {error && (
        <div className="bg-red-50 text-red-600 rounded-xl py-2 px-3 mb-3 text-sm text-center">
          {error}
        </div>
      )}

      <form onSubmit={submit} className="space-y-3">
        <input
          type="password"
          autoFocus
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Contraseña"
          className="w-full border border-gray-200 rounded-xl px-4 py-3 text-sm focus:outline-hidden focus:ring-2 focus:ring-purple-400"
        />
        <div className="flex gap-2">
          <button
            type="button"
            onClick={onBack}
            className="flex-1 py-2.5 rounded-2xl bg-gray-100 text-gray-600 font-semibold hover:bg-gray-200 transition-colors"
          >
            ← Volver
          </button>
          <button
            type="submit"
            disabled={!password || loading}
            className="flex-1 py-2.5 rounded-2xl bg-purple-600 text-white font-bold hover:bg-purple-700 transition-colors disabled:opacity-40"
          >
            {loading ? '⏳' : 'Entrar'}
          </button>
        </div>
      </form>
    </motion.div>
  );
}

export default ParentPasswordPrompt;
