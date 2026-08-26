import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import type { FC } from 'react';
import { useTaskConsistency } from '../hooks/queries/useConsistency';
import { ConsistencyStrip } from './ConsistencyStrip';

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
  const [isHovering, setIsHovering] = useState<'angry' | 'neutral' | 'happy' | null>(null);

  const feedbackOptions = [
    {
      type: 'angry' as const,
      emoji: '😡',
      bgColor: 'bg-red-100',
      borderColor: 'border-red-300',
      selectedBg: 'bg-red-200',
      selectedBorder: 'border-red-500'
    },
    {
      type: 'neutral' as const,
      emoji: '😐',
      bgColor: 'bg-yellow-100',
      borderColor: 'border-yellow-300',
      selectedBg: 'bg-yellow-200',
      selectedBorder: 'border-yellow-500'
    },
    {
      type: 'happy' as const,
      emoji: '😊',
      bgColor: 'bg-green-100',
      borderColor: 'border-green-300',
      selectedBg: 'bg-green-200',
      selectedBorder: 'border-green-500'
    }
  ];

  const handleOptionClick = (feedback: 'angry' | 'neutral' | 'happy') => {
    setSelectedFeedback(feedback);
    // Auto-confirm after selection with a slight delay for visual feedback
    setTimeout(() => {
      onFeedbackSelect(feedback);
      setSelectedFeedback(null);
    }, 300);
  };

  const handleCancel = () => {
    setSelectedFeedback(null);
    onCancel();
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 bg-black bg-opacity-30 flex items-center justify-center z-50 p-4"
          onClick={handleCancel}
        >
          <motion.div
            initial={{ scale: 0.5, opacity: 0, y: 50 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.5, opacity: 0, y: 50 }}
            transition={{ type: "spring", duration: 0.5, bounce: 0.3 }}
            className="bg-white rounded-3xl p-8 max-w-sm w-full shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Celebration emoji at top */}
            <motion.div
              initial={{ scale: 0 }}
              animate={{ scale: 1 }}
              transition={{ delay: 0.2, type: "spring", bounce: 0.6 }}
              className="text-center mb-6"
            >
              <div className="text-8xl mb-2">🎉</div>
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
                <div className="text-sm font-semibold text-gray-600">
                  Llevas {taskConsistency.completedDays} de {taskConsistency.scheduledDays} días
                </div>
              </motion.div>
            )}

            {/* Three big emoji options */}
            <div className="flex justify-center gap-4 mb-6">
              {feedbackOptions.map((option, index) => (
                <motion.button
                  key={option.type}
                  initial={{ scale: 0, rotate: -180 }}
                  animate={{ scale: 1, rotate: 0 }}
                  transition={{ 
                    delay: 0.4 + index * 0.1, 
                    type: "spring", 
                    bounce: 0.5 
                  }}
                  whileHover={{ 
                    scale: 1.2, 
                    y: -10,
                    transition: { duration: 0.2 }
                  }}
                  whileTap={{ scale: 0.9 }}
                  onClick={() => handleOptionClick(option.type)}
                  onHoverStart={() => setIsHovering(option.type)}
                  onHoverEnd={() => setIsHovering(null)}
                  className={`
                    w-24 h-24 rounded-3xl border-4 transition-all duration-200
                    ${selectedFeedback === option.type 
                      ? `${option.selectedBg} ${option.selectedBorder} ring-4 ring-blue-200` 
                      : `${option.bgColor} ${option.borderColor} hover:shadow-xl`
                    }
                    ${isHovering === option.type ? 'shadow-2xl' : 'shadow-lg'}
                  `}
                >
                  <motion.div 
                    className="text-5xl"
                    animate={{ 
                      rotate: isHovering === option.type ? [0, -10, 10, 0] : 0 
                    }}
                    transition={{ duration: 0.3 }}
                  >
                    {option.emoji}
                  </motion.div>

                  {/* Selection checkmark */}
                  <AnimatePresence>
                    {selectedFeedback === option.type && (
                      <motion.div
                        initial={{ scale: 0, opacity: 0 }}
                        animate={{ scale: 1, opacity: 1 }}
                        exit={{ scale: 0, opacity: 0 }}
                        className="absolute -top-2 -right-2 bg-blue-500 text-white rounded-full w-8 h-8 flex items-center justify-center text-lg font-bold shadow-lg"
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
                whileHover={{ scale: 1.1 }}
                whileTap={{ scale: 0.9 }}
                onClick={handleCancel}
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