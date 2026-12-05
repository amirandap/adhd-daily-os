import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { authClient } from '../core/services/auth-client';
import { apiFetch } from '../services/apiFetch';
import { ApiError } from '../core/services/api.service';
import { FAMILY_PATH } from '../context/FamilyContext';

export function SignupView() {
  const navigate = useNavigate();
  const [step, setStep] = useState<'account' | 'family'>('account');
  const [form, setForm] = useState({
    name: '',
    email: '',
    password: '',
    familyName: '',
    slug: '',
  });
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [slugAvailable, setSlugAvailable] = useState<boolean | null>(null);
  const [checkingSlug, setCheckingSlug] = useState(false);

  const handleChange = (field: string) => (e: React.ChangeEvent<HTMLInputElement>) => {
    setForm(f => ({ ...f, [field]: e.target.value }));
    if (field === 'slug') {
      setSlugAvailable(null);
    }
  };

  const handleSlugBlur = async () => {
    if (!form.slug || form.slug.length < 3) return;
    setCheckingSlug(true);
    try {
      // /api/family sits behind the shared API key (server.ts mounts apiKeyAuth
      // before it). Without the header this returns 401, never 404, so every
      // slug looked "taken" and the signup button stayed disabled.
      await apiFetch(`${FAMILY_PATH}/${encodeURIComponent(form.slug)}`);
      setSlugAvailable(false);
    } catch (err) {
      // Only 404 and 2xx carry a real answer. Anything else (401 from a missing
      // key, 5xx, a proxy error) means "unknown" — treat it as null so the form
      // stays usable instead of silently claiming the slug is taken.
      setSlugAvailable(err instanceof ApiError && err.status === 404 ? true : null);
    } finally {
      setCheckingSlug(false);
    }
  };

  const handleAccountNext = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name || !form.email || !form.password) {
      setError('Completa todos los campos');
      return;
    }
    if (form.password.length < 8) {
      setError('La contraseña debe tener al menos 8 caracteres');
      return;
    }
    setError('');
    setStep('family');
  };

  const handleFinalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.familyName || !form.slug) {
      setError('Completa el nombre y slug de la familia');
      return;
    }
    if (slugAvailable === false) {
      setError('Ese slug ya está en uso');
      return;
    }

    setIsLoading(true);
    setError('');

    try {
      // 1. Sign up with better-auth
      const { error: signUpError } = await authClient.signUp.email({
        email: form.email,
        password: form.password,
        name: form.name,
      });
      if (signUpError) throw new Error(signUpError.message || 'Error al crear cuenta');

      // 2. Create organization (family) with slug
      const { error: orgError } = await authClient.organization.create({
        name: form.familyName,
        slug: form.slug,
      });
      if (orgError) throw new Error(orgError.message || 'Error al crear familia');

      // 3. Redirect to family dashboard
      navigate(`/${form.slug}`);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Error al registrarse');
    } finally {
      setIsLoading(false);
    }
  };

  const slugify = (text: string) =>
    text.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');

  const handleFamilyNameChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setForm(f => ({ ...f, familyName: val, slug: f.slug || slugify(val) }));
    setSlugAvailable(null);
  };

  return (
    <div className="min-h-dvh bg-slate-100 flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-sm bg-white rounded-3xl p-6 shadow-lg">
        {/* Header */}
        <div className="text-center mb-6">
          <div className="text-5xl mb-2">🌟</div>
          <h1 className="text-2xl font-bold text-gray-800">Crear cuenta</h1>
          <p className="text-gray-500 text-sm mt-1">
            {step === 'account' ? 'Tus datos de acceso' : 'El nombre de tu familia'}
          </p>
        </div>

        {/* Step indicator */}
        <div className="flex gap-2 mb-6">
          {(['account', 'family'] as const).map((s, i) => (
            <div
              key={s}
              className={`flex-1 h-1.5 rounded-full transition-all ${
                (['account', 'family'] as const).indexOf(step) >= i ? 'bg-indigo-600' : 'bg-gray-200'
              }`}
            />
          ))}
        </div>

        {error && (
          <div role="alert" className="bg-red-50 text-red-700 rounded-xl py-2 px-4 mb-4 text-sm">
            {error}
          </div>
        )}

        {step === 'account' ? (
          <form onSubmit={handleAccountNext} className="space-y-4">
            <div>
              <label htmlFor="su-name" className="text-sm font-medium text-gray-700 mb-1 block">Nombre</label>
              <input id="su-name" autoComplete="name"
                type="text"
                value={form.name}
                onChange={handleChange('name')}
                placeholder="Tu nombre"
                className="w-full border border-gray-200 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
              />
            </div>
            <div>
              <label htmlFor="su-email" className="text-sm font-medium text-gray-700 mb-1 block">Email</label>
              <input id="su-email" autoComplete="email"
                type="email"
                value={form.email}
                onChange={handleChange('email')}
                placeholder="tu@email.com"
                className="w-full border border-gray-200 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
              />
            </div>
            <div>
              <label htmlFor="su-password" className="text-sm font-medium text-gray-700 mb-1 block">Contraseña</label>
              <input id="su-password" autoComplete="new-password"
                type="password"
                value={form.password}
                onChange={handleChange('password')}
                placeholder="Mínimo 8 caracteres"
                className="w-full border border-gray-200 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
              />
            </div>
            <button
              type="submit"
              className="w-full bg-indigo-600 hover:bg-indigo-700 text-white font-bold py-3 rounded-2xl transition-all active:scale-95"
            >
              Continuar →
            </button>
          </form>
        ) : (
          <form onSubmit={handleFinalSubmit} className="space-y-4">
            <div>
              <label htmlFor="su-family" className="text-sm font-medium text-gray-700 mb-1 block">Nombre de la familia</label>
              <input id="su-family"
                type="text"
                value={form.familyName}
                onChange={handleFamilyNameChange}
                placeholder="Familia García"
                className="w-full border border-gray-200 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
              />
            </div>
            <div>
              <label htmlFor="su-slug" className="text-sm font-medium text-gray-700 mb-1 block">URL de tu familia</label>
              <div className="flex items-center border border-gray-200 rounded-xl overflow-hidden focus-within:ring-2 focus-within:ring-indigo-400">
                <span className="px-2 py-3 text-xs sm:text-sm text-gray-600 bg-gray-50 shrink-0 border-r border-gray-200">{window.location.host}/</span>
                <input id="su-slug"
                  type="text"
                  value={form.slug}
                  onChange={handleChange('slug')}
                  onBlur={handleSlugBlur}
                  placeholder="mi-familia"
                  pattern="[a-z0-9-]+"
                  className="flex-1 min-w-0 px-3 py-3 text-sm focus:outline-none"
                />
                {checkingSlug && <span className="px-3 text-gray-600 text-xs">...</span>}
                {!checkingSlug && slugAvailable === true && <span className="px-3 text-green-700 text-sm" aria-label="Disponible">✓</span>}
                {!checkingSlug && slugAvailable === false && <span className="px-3 text-red-600 text-sm" aria-label="No disponible">✗</span>}
              </div>
              {slugAvailable === false && (
                <p className="text-xs text-red-600 mt-1" role="alert">Ese slug ya está en uso, elige otro</p>
              )}
              {slugAvailable === true && (
                <p className="text-xs text-green-600 mt-1">¡Disponible!</p>
              )}
              <p className="text-xs text-gray-600 mt-1">Solo letras minúsculas, números y guiones</p>
            </div>
            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => setStep('account')}
                className="flex-1 min-h-11 border-2 border-gray-200 text-gray-600 font-semibold py-3 rounded-2xl hover:bg-gray-50 transition-all"
              >
                ← Atrás
              </button>
              <button
                type="submit"
                disabled={isLoading || slugAvailable === false}
                className="flex-1 bg-indigo-600 hover:bg-indigo-700 text-white font-bold py-3 rounded-2xl transition-all active:scale-95 disabled:opacity-50"
              >
                {isLoading ? 'Creando...' : '🎉 Crear'}
              </button>
            </div>
          </form>
        )}

        <p className="text-center text-sm text-gray-500 mt-6">
          ¿Ya tienes cuenta?{' '}
          <Link to="/login" className="text-indigo-700 font-semibold hover:underline">
            Inicia sesión
          </Link>
        </p>
      </div>
    </div>
  );
}

export default SignupView;
