/**
 * RouletteModal
 *
 * Modal con animación tipo ruleta que selecciona aleatoriamente
 * una tarea de tipo `incentivos`. La selección real se obtiene del backend
 * (POST /api/roulette/spin); la animación local solo decora ese resultado.
 *
 * Flujo:
 *  1. Niño pulsa el botón "🎡 ¡Gira la ruleta!"
 *  2. Se monta el modal con la lista de tareas incentivo
 *  3. handleSpin llama al backend y, cuando responde, la animación se detiene
 *     en la tarea elegida con confetti + sonido especial
 *  4. Botón "¡Genial!" cierra el modal
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import Confetti from 'react-confetti';
import type { FC } from 'react';
import type { Task } from '../models';
import { soundPlayer } from '../utils/sounds';
import { IconDisplay } from './IconDisplay';
import { useModalA11y } from '../hooks/useModalA11y';

interface RouletteModalProps {
  tasks: Task[];
  onSpin: () => Promise<Task | null>;
  onClose: () => void;
  /** Tarea ya elegida hoy (cuando la ruleta ya fue girada anteriormente) */
  initialWinner?: Task | null;
}

const ITEM_HEIGHT = 96; // px per row in the spin column

export const RouletteModal: FC<RouletteModalProps> = ({ tasks, onSpin, onClose, initialWinner }) => {
  // If initialWinner is provided, start in 'stopped' phase showing the result
  const [phase, setPhase] = useState<'idle' | 'spinning' | 'stopped'>(initialWinner ? 'stopped' : 'idle');
  const [winner, setWinner] = useState<Task | null>(initialWinner ?? null);
  const [error, setError] = useState<string | null>(null);
  // Track if the spin happened in this session (to show confetti only on new spins)
  const [isNewSpin, setIsNewSpin] = useState(false);
  const cancelledRef = useRef(false);
  const reduceMotion = useReducedMotion();
  const dialogRef = useModalA11y<HTMLDivElement>({ isOpen: true, onClose });

  // Build a long, repeating reel of tasks so the spin looks continuous
  const reel = useMemo(() => {
    if (tasks.length === 0) return [];
    const repeats = Math.max(8, Math.ceil(40 / tasks.length));
    const out: Task[] = [];
    for (let i = 0; i < repeats; i += 1) out.push(...tasks);
    return out;
  }, [tasks]);

  useEffect(() => {
    // Reset al montar: StrictMode ejecuta mount → cleanup → mount.
    cancelledRef.current = false;
    return () => {
      cancelledRef.current = true;
    };
  }, []);

  const handleSpin = async () => {
    if (phase !== 'idle' || tasks.length === 0) return;
    setError(null);
    setPhase('spinning');
    try {
      // Soft "tick" sound at start
      soundPlayer.playCoinsEarned();
      const chosen = await onSpin();
      if (cancelledRef.current) return;
      if (!chosen) {
        setError('No se pudo girar la ruleta. Inténtalo de nuevo.');
        setPhase('idle');
        return;
      }
      setWinner(chosen);
      setIsNewSpin(true);
      // Let the spin animation play for ~1.8s before locking in the winner
      window.setTimeout(() => {
        if (cancelledRef.current) return;
        setPhase('stopped');
        soundPlayer.playTaskComplete();
      }, 1800);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Error al girar la ruleta';
      setError(message);
      setPhase('idle');
    }
  };

  const visibleHeight = ITEM_HEIGHT;

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4"
        onClick={phase === 'stopped' ? onClose : undefined}
      >
        {phase === 'stopped' && isNewSpin && !reduceMotion && (
          <Confetti
            recycle={false}
            numberOfPieces={80}
            gravity={0.25}
            tweenDuration={4000}
          />
        )}

        <motion.div
          ref={dialogRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby="roulette-modal-title"
          tabIndex={-1}
          initial={{ scale: 0.85, opacity: 0, y: 30 }}
          animate={{ scale: 1, opacity: 1, y: 0 }}
          exit={{ scale: 0.85, opacity: 0, y: 30 }}
          className="bg-gradient-to-br from-yellow-50 via-white to-orange-50 rounded-3xl shadow-2xl w-full max-w-md p-4 sm:p-6 text-center relative max-h-[90dvh] overflow-y-auto font-display"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Decorative ring */}
          <div
            aria-hidden
            className="absolute -top-8 -right-8 text-7xl opacity-20 select-none"
          >
            🎡
          </div>

          {/* Close button — always visible */}
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="absolute top-2 right-2 w-11 h-11 min-h-11 min-w-11 flex items-center justify-center rounded-full bg-gray-100 hover:bg-gray-200 active:scale-90 text-gray-700 font-bold text-lg transition-all z-20"
          >
            ✕
          </button>

          <h2 id="roulette-modal-title" className="text-xl sm:text-2xl font-extrabold text-orange-700 mb-1 leading-tight px-10">
            🎡 La Ruleta del Día
          </h2>
          <p className="text-base text-gray-700 mb-4" role="status" aria-live="polite">
            {phase === 'idle' && '¡Gira y descubre tu misión 3× monedas!'}
            {phase === 'spinning' && 'Girando…'}
            {phase === 'stopped' && (isNewSpin ? '¡Tu misión secreta de hoy! 🌟' : '¡Esta es tu misión de hoy! 🌟')}
          </p>

          {/* Spin window */}
          <div
            className="relative mx-auto rounded-2xl border-4 border-yellow-400 bg-white overflow-hidden shadow-inner"
            style={{ height: visibleHeight, width: '100%' }}
          >
            {/* Top / bottom fade */}
            <div className="pointer-events-none absolute inset-x-0 top-0 h-3 bg-gradient-to-b from-white to-transparent z-10" />
            <div className="pointer-events-none absolute inset-x-0 bottom-0 h-3 bg-gradient-to-t from-white to-transparent z-10" />
            {/* Selection indicator */}
            <div className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 h-[2px] bg-yellow-500/40 z-10" />

            {/* When stopped, show winner directly (no spring from spin end to avoid jump) */}
            {phase === 'stopped' && winner ? (
              <motion.div
                key={winner.id}
                role="status"
                aria-live="polite"
                aria-label={`Tu misión de hoy: ${winner.name}, ${winner.coins} monedas`}
                initial={{ scale: 0.5, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ type: 'spring', stiffness: 300, damping: 20 }}
                className="flex items-center justify-center gap-3 px-3 h-full"
              >
                <IconDisplay
                  icon={winner.emoji}
                  category={winner.skillId}
                  size={48}
                  entityType="task"
                />
                <div className="min-w-0 flex-1 text-left text-base font-bold leading-tight text-gray-800 line-clamp-2 break-words">
                  {winner.name}
                </div>
                <div className="shrink-0 text-amber-800 font-extrabold whitespace-nowrap">
                  🪙 {winner.coins}
                </div>
              </motion.div>
            ) : (
              <motion.div
                aria-hidden="true"
                initial={{ y: 0 }}
                animate={
                  phase === 'spinning'
                    ? { y: [0, -ITEM_HEIGHT * (reel.length - 4)] }
                    : { y: 0 }
                }
                transition={
                  phase === 'spinning'
                    ? { duration: 1.6, ease: [0.22, 0.61, 0.36, 1] }
                    : { duration: 0 }
                }
              >
                {reel.map((task, i) => (
                  <div
                    key={`${task.id}-${i}`}
                    className="flex items-center justify-center gap-3 px-3"
                    style={{ height: ITEM_HEIGHT }}
                  >
                    <IconDisplay
                      icon={task.emoji}
                      category={task.skillId}
                      size={48}
                      entityType="task"
                    />
                    <div className="min-w-0 flex-1 text-left text-base font-bold leading-tight text-gray-800 line-clamp-2 break-words">
                      {task.name}
                    </div>
                    <div className="shrink-0 text-amber-800 font-extrabold whitespace-nowrap">
                      🪙 {task.coins}
                    </div>
                  </div>
                ))}
              </motion.div>
            )}
          </div>

          {phase === 'stopped' && winner && (
            <motion.div
              initial={{ scale: 0.6, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ type: 'spring', stiffness: 180, damping: 12 }}
              className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-full bg-gradient-to-r from-yellow-300 to-amber-400 text-amber-950 font-extrabold text-base sm:text-lg shadow-lg"
            >
              🎡 BONUS 3× — gana {winner.coins * 3} 🪙
            </motion.div>
          )}

          {error && (
            <p role="alert" className="mt-3 text-red-700 text-sm font-semibold">⚠️ {error}</p>
          )}

          <div className="mt-5 flex justify-center gap-3">
            {phase === 'idle' && (
              <button
                type="button"
                onClick={handleSpin}
                disabled={tasks.length === 0}
                className="px-6 py-3 rounded-2xl text-white font-extrabold text-lg bg-gradient-to-r from-orange-500 to-pink-500 shadow-lg active:scale-95 transition-transform disabled:opacity-50 disabled:cursor-not-allowed"
              >
                🎡 ¡Gira la ruleta!
              </button>
            )}
            {phase === 'spinning' && (
              <div className="px-6 py-3 rounded-2xl bg-yellow-100 text-amber-900 font-bold">
                ⏳ Girando…
              </div>
            )}
            {phase === 'stopped' && (
              <button
                type="button"
                onClick={onClose}
                className="px-6 py-3 rounded-2xl text-white font-extrabold text-lg bg-gradient-to-r from-green-500 to-emerald-500 shadow-lg active:scale-95 transition-transform"
              >
                ¡Genial! ✨
              </button>
            )}
          </div>

          {phase === 'idle' && (
            <button
              type="button"
              onClick={onClose}
              className="mt-3 min-h-11 px-4 text-sm font-semibold text-gray-700 underline hover:text-gray-900"
            >
              Quizás más tarde
            </button>
          )}
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
};

export default RouletteModal;
