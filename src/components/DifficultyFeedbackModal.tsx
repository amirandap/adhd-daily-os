import { useState, useRef, useEffect } from 'react';
import { useModalA11y } from '../hooks/useModalA11y';
import { motion, AnimatePresence } from 'framer-motion';
import type { FC } from 'react';
import { useTaskConsistency } from '../hooks/queries/useConsistency';
import { ConsistencyStrip } from './ConsistencyStrip';
import { consistencyMessage } from '../utils/consistencyMessage';

interface DifficultyFeedbackModalProps {
  isOpen: boolean;
  onFeedbackSelect: (feedback: 'angry' | 'neutral' | 'happy') => void;
  onCancel: () => void;
  /** Tarea que se está por completar, para mostrar su constancia. */
  taskId?: string | null;
}

export const DifficultyFeedbackModal: FC<DifficultyFeedbackModalProps> = ({
  isOpen,
  onFeedbackSelect,
  onCancel,
  taskId
}) => {
  // La constancia se muestra ACÁ y no en cada tarjeta de la grilla: la tarjeta
  // compacta mide ~90px de alto y 7 puntos quedarían recortados. Este momento
  // además es el correcto — es justo antes de sumar el día de hoy, así que el
  // "llevas 4 de 7" aterriza pegado a la conducta que lo mueve.
  const { data: consistency } = useTaskConsistency();
  const taskConsistency = taskId
    ? consistency?.find(entry => entry.taskId === taskId)
    : undefined;
  const [selectedFeedback, setSelectedFeedback] = useState<'angry' | 'neutral' | 'happy' | null>(null);

  const feedbackOptions = [
    {
      type: 'angry' as const,
      emoji: '😡',
      label: 'Muy difícil',
      bgColor: 'bg-red-100',
      borderColor: 'border-red-300',
      selectedBg: 'bg-red-200',
      selectedBorder: 'border-red-500'
    },
    {
      type: 'neutral' as const,
      emoji: '😐',
      label: 'Más o menos',
      bgColor: 'bg-yellow-100',
      borderColor: 'border-yellow-300',
      selectedBg: 'bg-yellow-200',
      selectedBorder: 'border-yellow-500'
    },
    {
      type: 'happy' as const,
      emoji: '😊',
      label: 'Fácil',
      bgColor: 'bg-green-100',
      borderColor: 'border-green-300',
      selectedBg: 'bg-green-200',
      selectedBorder: 'border-green-500'
    }
  ];

  // Lock tras la primera selección: evita doble completado y timers colgados.
  const lockedRef = useRef(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onSelectRef = useRef(onFeedbackSelect);
  onSelectRef.current = onFeedbackSelect;

  const clearTimer = () => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  useEffect(() => {
    if (!isOpen) {
      lockedRef.current = false;
      clearTimer();
      // Si el padre cierra el modal con una selección pendiente, no dejar los
      // botones deshabilitados para la próxima apertura.
      setSelectedFeedback(null);
    }
  }, [isOpen]);

  useEffect(() => clearTimer, []);

  const handleOptionClick = (feedback: 'angry' | 'neutral' | 'happy') => {
    if (lockedRef.current) return;
    lockedRef.current = true;
    setSelectedFeedback(feedback);
    // Auto-confirm after selection with a slight delay for visual feedback
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      onSelectRef.current(feedback);
      setSelectedFeedback(null);
      lockedRef.current = false;
    }, 300);
  };

  const handleCancel = () => {
    clearTimer();
    lockedRef.current = false;
    setSelectedFeedback(null);
    onCancel();
  };

  const dialogRef = useModalA11y<HTMLDivElement>({ isOpen, onClose: handleCancel });

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 bg-black/40 flex items-center justify-center z-modal p-4"
          onClick={handleCancel}
        >
          <motion.div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="difficulty-feedback-title"
            tabIndex={-1}
            initial={{ scale: 0.8, opacity: 0, y: 30 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.8, opacity: 0, y: 30 }}
            transition={{ type: "spring", duration: 0.5, bounce: 0.3 }}
            className="bg-white rounded-3xl p-4 sm:p-8 max-w-sm w-full shadow-2xl max-h-[90dvh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Celebration emoji at top */}
            <motion.div
              initial={{ scale: 0 }}
              animate={{ scale: 1 }}
              transition={{ delay: 0.2, type: "spring", bounce: 0.6 }}
              className="text-center mb-3 sm:mb-4"
            >
              <div className="text-6xl sm:text-7xl mb-2" aria-hidden="true">🎉</div>
              <h2 id="difficulty-feedback-title" className="text-xl font-extrabold text-gray-800">¿Cómo te fue?</h2>
            </motion.div>

            {/* Constancia de la semana — sólo si la tarea tiene días programados */}
            {taskConsistency && taskConsistency.scheduledDays > 0 && (
              <motion.div
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.3 }}
                className="flex flex-col items-center gap-2 mb-6"
              >
                <ConsistencyStrip
                  days={taskConsistency.days}
                  taskName={taskConsistency.name}
                />
                <div className="text-sm font-semibold text-gray-700">
                  {consistencyMessage(taskConsistency.days, new Date().toLocaleDateString('en-CA')) ?? `Llevas ${taskConsistency.completedDays} de ${taskConsistency.scheduledDays} días`}
                </div>
              </motion.div>
            )}

            {/* Three big emoji options */}
            <div className="flex justify-center gap-2 sm:gap-4 mb-4 sm:mb-6">
              {feedbackOptions.map((option, index) => (
                <motion.button
                  key={option.type}
                  initial={{ scale: 0 }}
                  animate={{ scale: 1 }}
                  transition={{ 
                    delay: 0.4 + index * 0.1, 
                    type: "spring", 
                    bounce: 0.5 
                  }}
                  whileTap={{ scale: 0.9 }}
                  onClick={() => handleOptionClick(option.type)}
                  disabled={selectedFeedback !== null}
                  aria-label={option.label}
                  aria-pressed={selectedFeedback === option.type}
                  className={`
                    relative w-20 h-20 sm:w-24 sm:h-24 rounded-3xl border-4 transition-all duration-200
                    ${selectedFeedback === option.type 
                      ? `${option.selectedBg} ${option.selectedBorder} ring-4 ring-blue-200` 
                      : `${option.bgColor} ${option.borderColor} hover:shadow-xl`
                    }
                    shadow-lg
                  `}
                >
                  <div className="text-4xl sm:text-5xl" aria-hidden="true">
                    {option.emoji}
                  </div>

                  {/* Selection checkmark */}
                  <AnimatePresence>
                    {selectedFeedback === option.type && (
                      <motion.div
                        initial={{ scale: 0, opacity: 0 }}
                        animate={{ scale: 1, opacity: 1 }}
                        exit={{ scale: 0, opacity: 0 }}
                        className="absolute -top-2 -right-2 bg-blue-700 text-white rounded-full w-8 h-8 flex items-center justify-center text-lg font-bold shadow-lg"
                      >
                        ✓
                      </motion.div>
                    )}
                  </AnimatePresence>
                </motion.button>
              ))}
            </div>

            {/* Cancel button - just an X emoji */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.7 }}
              className="flex justify-center"
            >
              <motion.button
                whileTap={{ scale: 0.9 }}
                onClick={handleCancel}
                aria-label="Cerrar sin responder"
                className="w-12 h-12 bg-gray-200 rounded-full flex items-center justify-center text-2xl hover:bg-gray-300 transition-colors"
              >
                ❌
              </motion.button>
            </motion.div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};