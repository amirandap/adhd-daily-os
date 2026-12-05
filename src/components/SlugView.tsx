import { useEffect } from 'react';
import { useParams, Navigate, Link } from 'react-router-dom';
import { useFamily } from '../context/FamilyContext';
import { useAuth } from '../context/AuthContext';
import { MVPView } from './MVPView';
import { LoadingState } from './ui';

// Known app routes that shouldn't be treated as slugs
const RESERVED_SLUGS = new Set([
  'login', 'signup', 'admin', 'papa', 'timeline', 'calendario',
  'tienda', 'supermercado', 'asistente', 'health', 'api'
]);

export function SlugView() {
  const { slug } = useParams<{ slug: string }>();
  const { setSlug, family, isLoading, error } = useFamily();
  const { isAuthenticated } = useAuth();

  useEffect(() => {
    if (slug && !RESERVED_SLUGS.has(slug)) {
      setSlug(slug);
    }
  }, [slug, setSlug]);

  // If it's a reserved slug, redirect appropriately
  if (slug && RESERVED_SLUGS.has(slug)) {
    return <Navigate to={`/${slug}`} replace />;
  }

  if (isLoading) {
    return (
      <div className="h-dvh bg-slate-100 flex items-center justify-center">
        <LoadingState message="Cargando familia..." />
      </div>
    );
  }

  if (error || !family) {
    return (
      <div className="min-h-dvh bg-slate-100 flex items-center justify-center p-6">
        <div role="alert" className="bg-white rounded-3xl p-8 text-center max-w-sm">
          <div className="text-5xl mb-4" aria-hidden="true">🔍</div>
          <h2 className="text-xl font-bold text-gray-800 mb-2">Familia no encontrada</h2>
          <p className="text-gray-600 text-sm mb-4">El slug <strong>/{slug}</strong> no existe.</p>
          <a href="/signup" className="text-indigo-700 font-semibold hover:underline">
            ¿Crear esta familia?
          </a>
        </div>
      </div>
    );
  }

  // Rendering MVPView here requires a real session — its queries hit
  // /api/tasks, /api/rewards, etc., which are child-scoped and 401 for an
  // anonymous visitor no matter what family FamilyContext resolved (see
  // 2026-07-10 incident in CLAUDE.md: exposing them without auth would
  // reopen the multi-tenant isolation gap closed in 51b7b66/ad58811).
  if (isAuthenticated) {
    return <MVPView />;
  }

  return (
    <div className="min-h-dvh bg-slate-100 flex items-center justify-center p-6">
      <div className="bg-white rounded-3xl p-8 text-center max-w-sm">
        {family.logo ? (
          <img src={family.logo} alt={family.name} className="w-16 h-16 mx-auto mb-4 rounded-full object-cover" />
        ) : (
          <div className="text-5xl mb-4">🏠</div>
        )}
        <h2 className="text-xl font-bold text-gray-800 mb-1">{family.name}</h2>
        <p className="text-gray-600 text-sm mb-6">
          {family.children.length > 0
            ? `Pídele a papá/mamá que te ayude a entrar, ${family.children.map(c => c.name).join(', ')} ✨`
            : 'Pídele a papá/mamá que te ayude a entrar ✨'}
        </p>
        <Link
          to={`/login?familySlug=${encodeURIComponent(family.slug)}`}
          className="inline-block w-full bg-indigo-600 hover:bg-indigo-700 text-white font-bold py-3 rounded-2xl transition-all active:scale-95"
        >
          Iniciar sesión
        </Link>
      </div>
    </div>
  );
}
