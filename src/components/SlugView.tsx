import { useEffect } from 'react';
import { useParams, Navigate } from 'react-router-dom';
import { useFamily } from '../context/FamilyContext';
import { MVPView } from './MVPView';

// Known app routes that shouldn't be treated as slugs
const RESERVED_SLUGS = new Set([
  'login', 'signup', 'admin', 'papa', 'timeline', 'calendario',
  'tienda', 'supermercado', 'asistente', 'health', 'api'
]);

export function SlugView() {
  const { slug } = useParams<{ slug: string }>();
  const { setSlug, family, isLoading, error } = useFamily();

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
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100vh', fontSize: '2rem' }}>
        ⏳ Cargando familia...
      </div>
    );
  }

  if (error || !family) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-purple-500 to-blue-500 flex items-center justify-center p-6">
        <div className="bg-white rounded-3xl p-8 text-center max-w-sm">
          <div className="text-5xl mb-4">🔍</div>
          <h2 className="text-xl font-bold text-gray-800 mb-2">Familia no encontrada</h2>
          <p className="text-gray-500 text-sm mb-4">El slug <strong>/{slug}</strong> no existe.</p>
          <a href="/signup" className="text-purple-600 font-semibold hover:underline">
            ¿Crear esta familia?
          </a>
        </div>
      </div>
    );
  }

  // Render the existing MVPView — it reads child data via React Query
  // The FamilyContext provides the correct childId
  return <MVPView />;
}
