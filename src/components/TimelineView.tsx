import { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import { motion } from 'framer-motion';
import { Home, BarChart3, Star, LayoutGrid } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { DifficultyFeedbackModal } from './DifficultyFeedbackModal';
import { Celebration } from './Celebration';
import { IconDisplay } from './IconDisplay';
import { PurchaseToast } from './PurchaseToast';
import { getTaskCompletionPhrase, type MotivationalPhrase } from '../utils/motivationalPhrases';
import { useTaskContext } from '../state/tasks';
import { useNow } from '../hooks/useNow';
import { useRewardContext } from '../context/useRewardContext';
import { SoundService, TaskActivationService } from '../services';
import type { Task } from '../models/interfaces';
import type { FC } from 'react';
import './TimelineView.css';
import { Logger } from '../utils/logger';

// Componente de curva SVG punteada
const DashedCurve: FC<{ reverse?: boolean; height?: number }> = ({ reverse = false, height = 120 }) => {
  // Curva más pronunciada para mejor efecto visual
  const pathD = reverse
    ? `M 0 0 Q 200 ${height}, 400 0` // Curva hacia la derecha
    : `M 400 0 Q 200 ${height}, 0 0`; // Curva hacia la izquierda

  return (
    <div className="relative w-full flex justify-center" style={{ height: `${height}px` }}>
      <svg
        width="400"
        height={height + 20}
        viewBox={`0 0 400 ${height + 20}`}
        className="absolute"
        preserveAspectRatio="xMidYMid meet"
      >
        <path
          d={pathD}
          stroke="#D1D5DB"
          strokeWidth="4"
          strokeDasharray="12 12"
          fill="none"
          strokeLinecap="round"
        />
        {/* Puntitos decorativos en la curva */}
        <circle cx="100" cy={height / 2} r="4" fill="#9CA3AF" opacity="0.5" />
        <circle cx="200" cy={height} r="4" fill="#9CA3AF" opacity="0.5" />
        <circle cx="300" cy={height / 2} r="4" fill="#9CA3AF" opacity="0.5" />
      </svg>
    </div>
  );
};

// Componente de tarjeta de tarea en timeline
interface TimelineTaskCardProps {
  task: Task;
  isAvailable: boolean;
  isCompleted: boolean;
  isNextTask?: boolean;
  onClick: () => void;
  position: 'left' | 'right';
  index: number;
}

const TimelineTaskCard: FC<TimelineTaskCardProps> = ({ 
  task, 
  isAvailable, 
  isCompleted, 
  isNextTask = false,
  onClick, 
  position, 
  index 
}) => {
  // Colores por categoría
  const categoryColors = {
    higiene: { bg: 'from-purple-200 to-purple-100', shadow: 'shadow-purple-200', emoji: '🦷' },
    orden: { bg: 'from-blue-200 to-blue-100', shadow: 'shadow-blue-200', emoji: '🧹' },
    responsabilidad: { bg: 'from-green-200 to-green-100', shadow: 'shadow-green-200', emoji: '🐕' },
    creatividad: { bg: 'from-yellow-200 to-yellow-100', shadow: 'shadow-yellow-200', emoji: '🎨' },
    ejercicio: { bg: 'from-pink-200 to-pink-100', shadow: 'shadow-pink-200', emoji: '🏃' },
  };

  const colors = categoryColors[task.skillId as keyof typeof categoryColors] || {
    bg: 'from-gray-200 to-gray-100',
    shadow: 'shadow-gray-200',
    emoji: '😊',
  };

  // Estados visuales
  const isLocked = !isAvailable && !isCompleted;
  const isInteractive = isAvailable && !isCompleted;
  const statusLabel = isCompleted
    ? 'Completada'
    : isLocked
      ? 'Bloqueada'
      : isNextTask
        ? 'Próxima actividad'
        : 'Disponible';

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    onClick();
  };

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.8 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ 
        delay: index * 0.15,
        type: "spring",
        stiffness: 200,
        damping: 15
      }}
      className={`relative w-full max-w-md mx-auto flex items-center gap-6 ${
        position === 'right' ? 'flex-row-reverse' : 'flex-row'
      }`}
    >
      {/* Sticker/Avatar del personaje - MUCHO MÁS GRANDE */}
      <motion.div
        whileHover={isAvailable && !isCompleted ? { scale: 1.15, rotate: 8 } : {}}
        whileTap={isAvailable && !isCompleted ? { scale: 0.92 } : {}}
        className={`
          relative flex-shrink-0
          w-40 h-40 rounded-full 
          flex items-center justify-center
          shadow-2xl cursor-pointer
          bg-gradient-to-br ${isCompleted ? 'from-gray-200 to-gray-300 completed-character' : colors.bg}
          border-8 ${isNextTask ? 'border-yellow-400' : 'border-white'}
          ${!isCompleted && !isLocked ? colors.shadow : ''}
          ${isAvailable && !isCompleted ? 'task-available-pulse' : ''}
          ${isNextTask ? 'ring-4 ring-yellow-300 ring-opacity-75' : ''}
          no-select timeline-interactive
        `}
        onClick={isInteractive ? onClick : undefined}
        onKeyDown={isInteractive ? handleKeyDown : undefined}
        role={isInteractive ? 'button' : undefined}
        tabIndex={isInteractive ? 0 : undefined}
        aria-label={isInteractive ? `${task.name}. ${statusLabel}` : undefined}
        style={{
          filter: isLocked ? 'grayscale(100%)' : 'none',
        }}
      >
        {/* Emoji del personaje - GIGANTE */}
        <div className="text-8xl transform scale-110" aria-hidden="true">
          <IconDisplay icon={task.emoji || colors.emoji} size={96} />
        </div>

        {/* Badge de completado */}
        {isCompleted && (
          <motion.div 
            initial={{ scale: 0 }}
            animate={{ scale: 1 }}
            className="absolute -top-3 -right-3 w-14 h-14 bg-gradient-to-br from-green-400 to-green-600 rounded-full flex items-center justify-center text-white shadow-xl border-4 border-white"
          >
            <span className="text-3xl">✓</span>
          </motion.div>
        )}
        
        {/* Badge de "Próxima actividad" */}
        {isNextTask && !isCompleted && (
          <motion.div 
            initial={{ scale: 0, rotate: -20 }}
            animate={{ scale: 1, rotate: 0 }}
            transition={{ delay: 0.3 }}
            className="absolute -top-2 -left-2 px-3 py-1 bg-gradient-to-r from-yellow-400 to-orange-500 rounded-full text-white text-xs font-bold shadow-xl border-2 border-white"
          >
            ⏰ PRÓXIMA
          </motion.div>
        )}
        
        {/* Candado para bloqueadas */}
        {isLocked && (
          <div className="absolute -bottom-4 w-12 h-12 bg-gray-700 rounded-full flex items-center justify-center shadow-xl text-2xl">
            🔒
          </div>
        )}
      </motion.div>

      {/* Etiqueta de nombre + Botón Start */}
      <div className="flex-1 flex flex-col items-center gap-3">
        <motion.div
          whileHover={isAvailable && !isCompleted ? { scale: 1.05 } : {}}
          className={`
            w-full max-w-[220px]
            rounded-3xl px-8 py-4 shadow-lg
            ${isCompleted 
              ? 'bg-gray-200 border-4 border-gray-400' 
              : isLocked 
                ? 'bg-gray-100 border-2 border-gray-300 opacity-60'
                : `bg-gradient-to-br ${colors.bg} border-2 border-white`
            }
          `}
        >
          <div className="text-center">
            <div className={`font-black text-lg ${
              isCompleted ? 'text-gray-600' : 'text-gray-800'
            }`}>
              {task.name}
              <span className="sr-only"> — {statusLabel}</span>
            </div>

            {/* Información de horario */}
            {(task.startTime || task.endTime) && (
              <div className={`text-sm mt-1 ${
                isNextTask ? 'text-orange-600 font-semibold' : 'text-gray-500'
              }`}>
                {task.startTime && task.endTime ? 
                  `${task.startTime} - ${task.endTime}` :
                  task.startTime ? 
                    `Desde ${task.startTime}` :
                    `Hasta ${task.endTime}`
                }
              </div>
            )}

            {/* Estrellas de dificultad */}
            {task.coins && (
              <div
                className="flex justify-center gap-1 mt-2"
                aria-label={`${task.coins} de 3 estrellas`}
              >
                {Array.from({ length: 3 }).map((_, i) => (
                  <span
                    key={i}
                    aria-hidden="true"
                    className={`text-2xl ${i < (task.coins || 0) ? 'opacity-100' : 'opacity-30'}`}
                  >
                    ⭐
                  </span>
                ))}
              </div>
            )}
          </div>
        </motion.div>

        {/* Botón Start/Done */}
        {isAvailable && !isCompleted && (
          <motion.button
            type="button"
            aria-label={`Empezar ${task.name}`}
            initial={{ scale: 0 }}
            animate={{ scale: 1 }}
            whileHover={{ scale: 1.15 }}
            whileTap={{ scale: 0.9 }}
            onClick={onClick}
            className="
              start-button-gradient
              text-white rounded-full
              px-10 py-3 font-black text-lg shadow-xl
              transition-all border-4 border-white
              no-select timeline-interactive
            "
          >
            Start
          </motion.button>
        )}
      </div>
    </motion.div>
  );
};

export const TimelineView: FC = () => {
  const navigate = useNavigate();
  
  const { 
    state: taskState, 
    completeTask: completeTaskAction,
    getTaskById 
  } = useTaskContext();
  const { userStats } = useRewardContext();

  const [showFeedbackModal, setShowFeedbackModal] = useState(false);
  const [pendingTaskId, setPendingTaskId] = useState<string | null>(null);
  const [showCelebration, setShowCelebration] = useState(false);
  const [celebrationPhrase, setCelebrationPhrase] = useState<MotivationalPhrase | null>(null);
  const [showToast, setShowToast] = useState(false);

  // Refs para auto-scroll
  const taskRefs = useRef<{ [key: string]: HTMLDivElement | null }>({});
  const timelineContainerRef = useRef<HTMLDivElement | null>(null);

  const totalCoins = userStats?.availableCoins || userStats?.totalCoins || 0;

  // Tareas con estado de completado
  const tasksWithCompletionStatus = taskState.tasksWithCompleted;

  const now = useNow();

  // "Ver Ruta" es una línea de tiempo — solo tiene sentido mostrar tareas con
  // horario definido, ordenadas por hora. Una tarea sin startTime/endTime es
  // "siempre visible" en la vista de tarjetas (ver taskActivation.ts), pero
  // no tiene un lugar natural en una ruta cronológica, así que se excluye aquí.
  const scheduledTasks = useMemo(() => {
    return tasksWithCompletionStatus
      .filter(task => task.startTime || task.endTime)
      .sort((a, b) => {
        const timeA = a.startTime || a.endTime || '00:00';
        const timeB = b.startTime || b.endTime || '00:00';
        return timeA.localeCompare(timeB);
      });
  }, [tasksWithCompletionStatus]);

  // Encontrar la próxima actividad según la hora del día
  const findNextAvailableTask = useMemo(() => {
    const currentTimeString = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}`;

    // Encontrar la próxima actividad (la primera que aún no ha empezado o está activa)
    const nextTask = scheduledTasks.find(task => {
      const taskTime = task.endTime || task.startTime;
      if (!taskTime) return false;
      
      // Si la tarea tiene hora de fin, usar esa como referencia
      // Si solo tiene hora de inicio, asumir que está disponible después de esa hora
      if (task.endTime) {
        return currentTimeString <= task.endTime;
      } else if (task.startTime) {
        return currentTimeString >= task.startTime;
      }
      
      return false;
    });
    
    // Si no hay tareas con horario específico o todas han pasado, buscar la
    // primera tarea programada no completada (dentro de las que sí se
    // renderizan en la ruta — resaltar una tarea sin horario no tendría
    // ningún elemento visible al cual apuntar).
    if (!nextTask) {
      return scheduledTasks.find(task =>
        !task.completed && TaskActivationService.canCompleteTask(task)
      );
    }

    return nextTask;
  }, [scheduledTasks, now]);

  // Auto-scroll a la próxima tarea disponible
  const scrollToNextTask = useCallback(() => {
    const nextTask = findNextAvailableTask;
    if (nextTask && taskRefs.current[nextTask.id]) {
      const element = taskRefs.current[nextTask.id];
      if (element) {
        // Scroll suave al centro de la pantalla
        element.scrollIntoView({
          behavior: 'smooth',
          block: 'center',
          inline: 'nearest'
        });
      }
    }
  }, [findNextAvailableTask]);

  // Auto-scroll al montar el componente (primera carga)
  useEffect(() => {
    const timer = setTimeout(() => {
      scrollToNextTask();
    }, 500); // Delay para que el componente se renderice completamente
    
    return () => clearTimeout(timer);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Auto-actualizar el timeline cada minuto para reflejar cambios de tiempo
  useEffect(() => {
    const interval = setInterval(() => {
      // Forzar re-cálculo de la próxima tarea
      scrollToNextTask();
    }, 60000); // Cada minuto

    return () => clearInterval(interval);
  }, [scrollToNextTask]);

  // Auto-scroll después de completar una tarea
  useEffect(() => {
    if (!showCelebration && !showFeedbackModal) {
      // Si no hay modales visibles, hacer scroll a la siguiente
      const timer = setTimeout(() => {
        scrollToNextTask();
      }, 300);
      
      return () => clearTimeout(timer);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [taskState.todayProgress, showCelebration, showFeedbackModal]);

  const handleTaskClick = (taskId: string) => {
    const task = getTaskById(taskId);
    if (!task) return;

    if (showFeedbackModal || pendingTaskId) {
      Logger.debug('⚠️ Ya hay una operación en progreso');
      return;
    }

    const isCompleted = taskState.todayProgress[taskId]?.completed || false;
    
    if (!isCompleted && TaskActivationService.canCompleteTask(task)) {
      setPendingTaskId(taskId);
      setShowFeedbackModal(true);
    }
  };

  const handleFeedbackSelect = async (feedback: 'angry' | 'neutral' | 'happy') => {
    const taskIdToComplete = pendingTaskId;
    
    if (!taskIdToComplete) return;
    
    setPendingTaskId(null);
    setShowFeedbackModal(false);
    
    try {
      await completeTaskAction(taskIdToComplete, feedback);
      SoundService.playTaskComplete();
      
      const phrase = getTaskCompletionPhrase();
      setCelebrationPhrase(phrase);
      setShowCelebration(true);
      
      // Auto-scroll a la siguiente tarea después de la celebración
      setTimeout(() => {
        scrollToNextTask();
      }, 2000); // Esperar que termine la celebración
    } catch (error) {
      Logger.error('❌ Error completing task:', error);
    }
  };

  const handleFeedbackCancel = () => {
    setPendingTaskId(null);
    setShowFeedbackModal(false);
  };

  if (taskState.loading) {
    return (
      <div className="h-screen bg-gradient-to-br from-blue-50 via-purple-50 to-pink-50 flex items-center justify-center">
        <div className="text-center" role="status" aria-live="polite">
          <div className="text-6xl mb-4" aria-hidden="true">⏳</div>
          <div className="text-xl text-gray-600">Cargando rutinas...</div>
        </div>
      </div>
    );
  }

  return (
    <div className="h-screen bg-gradient-to-br from-blue-50 via-purple-50 to-pink-50 flex flex-col overflow-hidden">
      {/* Header con avatar y monedas */}
      <motion.div
        initial={{ opacity: 0, y: -30 }}
        animate={{ opacity: 1, y: 0 }}
        className="bg-white rounded-b-3xl shadow-xl p-4 mb-4 flex-shrink-0"
      >
        <div className="flex items-center justify-between max-w-md mx-auto">
          {/* Avatar */}
          <div className="w-16 h-16 rounded-full bg-gradient-to-br from-purple-300 to-pink-300 border-4 border-white shadow-lg overflow-hidden" aria-hidden="true">
            <div className="w-full h-full flex items-center justify-center text-3xl">
              👤
            </div>
          </div>

          {/* Monedas */}
          <motion.div
            className="flex items-center gap-2 bg-gradient-to-r from-yellow-400 to-amber-500 rounded-full px-6 py-3 shadow-lg"
            whileHover={{ scale: 1.05 }}
            role="status"
            aria-live="polite"
            aria-label={`${totalCoins} monedas`}
          >
            <div className="text-3xl font-black text-white" aria-hidden="true">
              {totalCoins} 🔥
            </div>
          </motion.div>

          {/* Botón para volver a Cards View */}
          <motion.button
            type="button"
            whileHover={{ scale: 1.1 }}
            whileTap={{ scale: 0.9 }}
            onClick={() => navigate('/')}
            className="p-3 bg-purple-500 rounded-full shadow-lg hover:bg-purple-600 transition-colors"
            title="Ver como Tarjetas"
            aria-label="Ver como Tarjetas"
          >
            <LayoutGrid size={24} className="text-white" />
          </motion.button>
        </div>
      </motion.div>

      {/* Timeline de tareas */}
      <div 
        ref={timelineContainerRef}
        className="flex-1 overflow-y-auto smooth-scroll"
        style={{ 
          overscrollBehavior: 'contain',
          WebkitOverflowScrolling: 'touch'
        }}
      >
        <div className="max-w-3xl mx-auto px-4 pb-32 pt-4">
          {scheduledTasks.length === 0 && (
            <div className="text-center py-16 px-6">
              <div className="text-6xl mb-4">🗺️</div>
              <p className="text-xl font-bold text-gray-600 mb-1">Sin ruta todavía</p>
              <p className="text-gray-400">
                Ninguna tarea tiene horario asignado. Agrega una hora de inicio o fin
                a las tareas en Admin para que aparezcan aquí.
              </p>
            </div>
          )}
          {scheduledTasks.map((task, index) => {
            const position = index % 2 === 0 ? 'left' : 'right';
            const isAvailable = TaskActivationService.canCompleteTask(task);
            const isCompleted = task.completed;
            const isNextTask = findNextAvailableTask?.id === task.id;
            const showCurve = index < scheduledTasks.length - 1;

            return (
              <div 
                key={task.id} 
                ref={(el) => { taskRefs.current[task.id] = el; }}
                className="relative timeline-task-card"
              >
                {/* Tarjeta de tarea */}
                <TimelineTaskCard
                  task={task}
                  isAvailable={isAvailable}
                  isCompleted={isCompleted}
                  isNextTask={isNextTask}
                  onClick={() => handleTaskClick(task.id)}
                  position={position}
                  index={index}
                />

                {/* Curva punteada conectando tareas */}
                {showCurve && (
                  <div className="my-2">
                    <DashedCurve reverse={position === 'left'} height={100} />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Bottom Navigation */}
      <motion.div
        initial={{ opacity: 0, y: 50 }}
        animate={{ opacity: 1, y: 0 }}
        className="fixed bottom-0 left-0 right-0 bg-white rounded-t-3xl shadow-2xl p-4"
      >
        <div className="flex justify-around items-center max-w-md mx-auto">
          <motion.button
            type="button"
            aria-label="Inicio"
            whileHover={{ scale: 1.1 }}
            whileTap={{ scale: 0.9 }}
            className="p-4"
          >
            <Home size={32} className="text-gray-700" aria-hidden="true" />
          </motion.button>
          <motion.button
            type="button"
            aria-label="Estadísticas"
            whileHover={{ scale: 1.1 }}
            whileTap={{ scale: 0.9 }}
            className="p-4"
          >
            <BarChart3 size={32} className="text-gray-400" aria-hidden="true" />
          </motion.button>
          <motion.button
            type="button"
            aria-label="Favoritos"
            whileHover={{ scale: 1.1 }}
            whileTap={{ scale: 0.9 }}
            className="p-4"
          >
            <Star size={32} className="text-gray-400" aria-hidden="true" />
          </motion.button>
        </div>
      </motion.div>

      {/* Modales */}
      <Celebration 
        isVisible={showCelebration}
        onComplete={() => {
          setShowCelebration(false);
          setCelebrationPhrase(null);
        }}
        customPhrase={celebrationPhrase || undefined}
      />

      <DifficultyFeedbackModal
        isOpen={showFeedbackModal}
        onFeedbackSelect={handleFeedbackSelect}
        onCancel={handleFeedbackCancel}
      />

      <PurchaseToast
        isVisible={showToast}
        reward={null}
        onComplete={() => setShowToast(false)}
      />
    </div>
  );
};

export default TimelineView;
