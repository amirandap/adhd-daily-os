import type { MotivationalPhrase } from '../utils/motivationalPhrases';

/** Celebración calmada: check estático y frase corta, sin movimiento. */
export function CompactCelebration({ phrase }: { phrase: MotivationalPhrase | null }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-x-0 bottom-24 flex justify-center pointer-events-none z-modal px-4"
    >
      <div className="flex items-center gap-3 rounded-2xl bg-white shadow-lg border-2 border-green-300 px-5 py-3">
        <span aria-hidden="true" className="text-3xl text-green-600">✓</span>
        <span className="text-lg font-bold text-gray-800">{phrase?.text ?? '¡Muy bien!'}</span>
      </div>
    </div>
  );
}
