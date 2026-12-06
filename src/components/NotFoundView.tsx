import { ButtonLink } from './ui';

export function NotFoundView() {
  return (
    <main className="min-h-dvh bg-slate-100 flex items-center justify-center p-6">
      <div className="bg-white rounded-3xl p-8 text-center max-w-sm shadow-lg">
        <div className="text-6xl mb-4" aria-hidden="true">🧭</div>
        <h1 className="text-2xl font-bold text-gray-800 mb-2">Esta página no existe</h1>
        <p className="text-gray-700 mb-6">La dirección no es correcta o ya no está disponible.</p>
        <ButtonLink to="/" size="lg">
          Volver al inicio
        </ButtonLink>
      </div>
    </main>
  );
}
