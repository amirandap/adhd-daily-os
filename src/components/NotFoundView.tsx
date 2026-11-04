import { Link } from 'react-router-dom';

export function NotFoundView() {
  return (
    <main className="min-h-screen bg-gradient-to-br from-purple-500 to-blue-500 flex items-center justify-center p-6">
      <div className="bg-white rounded-3xl p-8 text-center max-w-sm shadow-2xl">
        <div className="text-6xl mb-4" aria-hidden="true">🧭</div>
        <h1 className="text-2xl font-bold text-gray-800 mb-2">Esta página no existe</h1>
        <p className="text-gray-700 mb-6">La dirección no es correcta o ya no está disponible.</p>
        <Link
          to="/"
          className="inline-block px-6 py-3 bg-purple-600 text-white rounded-xl font-semibold hover:bg-purple-700 transition-colors"
        >
          Volver al inicio
        </Link>
      </div>
    </main>
  );
}
