/**
 * Calendar Timeline View
 * Timeline que muestra actividades del calendario ICS del niño
 */
import { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import { motion } from 'framer-motion';
import { Home, Star, LayoutGrid, Calendar as CalendarIcon, Settings } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { IconDisplay } from './IconDisplay';
import { CalendarConfig } from './CalendarConfig';
import { useICSCalendar } from '../hooks/useICSCalendar';
import { useUserStats } from '../hooks/queries/useUserStats';
import type { ChichiCalendarEvent } from '../types/icsCalendar';
import type { FC } from 'react';
import './TimelineView.css';
import { Logger } from '../utils/logger';
import { Celebration } from './Celebration';
import { soundPlayer } from '../utils/sounds';
import { getTaskCompletionPhrase, type MotivationalPhrase } from '../utils/motivationalPhrases';
import { formatTime12h } from '../utils/timeHelpers';

// Componente de curva SVG punteada
const DashedCurve: FC<{ reverse?: boolean; height?: number }> = ({ reverse = false, height = 120 }) => {
  const pathD = reverse
    ? `M 0 0 Q 200 ${height}, 400 0`
    : `M 400 0 Q 200 ${height}, 0 0`;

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
        <circle cx="100" cy={height / 2} r="4" fill="#9CA3AF" opacity="0.5" />
        <circle cx="200" cy={height} r="4" fill="#9CA3AF" opacity="0.5" />
        <circle cx="300" cy={height / 2} r="4" fill="#9CA3AF" opacity="0.5" />
      </svg>
    </div>
  );
};

// Componente de tarjeta de evento de calendario
interface CalendarEventCardProps {
  event: ChichiCalendarEvent;
  isNextEvent?: boolean;
  onClick: () => void;
  position: 'left' | 'right';
  index: number;
}

const CalendarEventCard: FC<CalendarEventCardProps> = ({ 
  event, 
  isNextEvent = false,
  onClick, 
  position, 
  index 
}) => {
  // Colores por categoría
  const categoryColors = {
    higiene: { bg: 'from-purple-200 to-purple-100', shadow: 'shadow-purple-200' },
    orden: { bg: 'from-blue-200 to-blue-100', shadow: 'shadow-blue-200' },
    responsabilidad: { bg: 'from-green-200 to-green-100', shadow: 'shadow-green-200' },
    creatividad: { bg: 'from-yellow-200 to-yellow-100', shadow: 'shadow-yellow-200' },
    ejercicio: { bg: 'from-pink-200 to-pink-100', shadow: 'shadow-pink-200' },
    otro: { bg: 'from-gray-200 to-gray-100', shadow: 'shadow-gray-200' }
  };

  const colors = categoryColors[event.category] || categoryColors.otro;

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
      {/* Avatar del evento */}
      <motion.div
        whileHover={!event.isCompleted ? { scale: 1.15, rotate: 8 } : {}}
        whileTap={!event.isCompleted ? { scale: 0.92 } : {}}
        className={`
          relative flex-shrink-0
          w-40 h-40 rounded-full 
          flex items-center justify-center
          shadow-2xl cursor-pointer
          bg-gradient-to-br ${event.isCompleted ? 'from-gray-200 to-gray-300 completed-character' : colors.bg}
          border-8 ${isNextEvent ? 'border-yellow-400' : 'border-white'}
          ${!event.isCompleted ? colors.shadow : ''}
          ${isNextEvent ? 'ring-4 ring-yellow-300 ring-opacity-75' : ''}
          no-select timeline-interactive
        `}
        onClick={!event.isCompleted ? onClick : undefined}
        style={{
          filter: event.isCompleted ? 'grayscale(70%)' : 'none',
        }}
      >
        {/* Emoji del evento */}
        <div className="text-8xl transform scale-110">
          <IconDisplay icon={event.emoji || '📅'} size={96} />
        </div>

        {/* Badge de completado */}
        {event.isCompleted && (
          <motion.div 
            initial={{ scale: 0 }}
            animate={{ scale: 1 }}
            className="absolute -top-3 -right-3 w-14 h-14 bg-gradient-to-br from-green-400 to-green-600 rounded-full flex items-center justify-center text-white shadow-xl border-4 border-white"
          >
            <span className="text-3xl">✓</span>
          </motion.div>
        )}
        
        {/* Badge de "Próxima actividad" */}
        {isNextEvent && !event.isCompleted && (
          <motion.div 
            initial={{ scale: 0, rotate: -20 }}
            animate={{ scale: 1, rotate: 0 }}
            transition={{ delay: 0.3 }}
            className="absolute -top-2 -left-2 px-3 py-1 bg-gradient-to-r from-yellow-400 to-orange-500 rounded-full text-white text-xs font-bold shadow-xl border-2 border-white"
          >
            ⏰ PRÓXIMA
          </motion.div>
        )}
      </motion.div>

      {/* Información del evento */}
      <div className="flex-1 flex flex-col items-center gap-3">
        <motion.div
          whileHover={!event.isCompleted ? { scale: 1.05 } : {}}
          className={`
            w-full max-w-[220px]
            rounded-3xl px-8 py-4 shadow-lg
            ${event.isCompleted 
              ? 'bg-gray-200 border-4 border-gray-400' 
              : `bg-gradient-to-br ${colors.bg} border-2 border-white`
            }
          `}
        >
          <div className="text-center">
            <div className={`font-black text-lg ${
              event.isCompleted ? 'text-gray-600' : 'text-gray-800'
            }`}>
              {event.name}
            </div>

            {/* Horario */}
            <div className={`text-sm mt-1 ${
              isNextEvent ? 'text-orange-600 font-semibold' : 'text-gray-500'
            }`}>
              {formatTime12h(event.startTime)} - {formatTime12h(event.endTime)}
            </div>

            {/* Ubicación */}
            {event.location && (
              <div className="text-xs text-gray-500 mt-1">
                📍 {event.location}
              </div>
            )}

            {/* Monedas de recompensa */}
            {event.coins && event.coins > 0 && (
              <div className="flex justify-center gap-1 mt-2">
                <span className="text-sm font-bold text-yellow-600">
                  {event.coins} 🪙
                </span>
              </div>
            )}
          </div>
        </motion.div>

        {/* Botón Start/Done */}
        {!event.isCompleted && (
          <motion.button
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
            ¡Listo!
          </motion.button>
        )}
      </div>
    </motion.div>
  );
};

export const CalendarTimelineView: FC = () => {
  const navigate = useNavigate();
  const { data: userStats = null } = useUserStats();
  
  // Estado del calendario ICS
  const { 
    state: calendarState, 
    getTodayEvents, 
    markEventCompleted, 
    isConfigured,
    refreshEvents
  } = useICSCalendar();

  // Estados locales
  const [todayEvents, setTodayEvents] = useState<ChichiCalendarEvent[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showConfig, setShowConfig] = useState(false);
  const [celebrationPhrase, setCelebrationPhrase] = useState<MotivationalPhrase | null>(null);

  // Refs para auto-scroll
  const eventRefs = useRef<{ [key: string]: HTMLDivElement | null }>({});

  const totalCoins = userStats?.availableCoins ?? 0;

  // Cargar eventos de hoy
  const loadTodayEvents = useCallback(async () => {
    if (!isConfigured) return;

    setLoading(true);
    setError(null);

    try {
      const events = await getTodayEvents();
      setTodayEvents(events);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al cargar eventos');
    } finally {
      setLoading(false);
    }
  }, [isConfigured, getTodayEvents]);

  // Cargar eventos al montar o cuando se configure
  useEffect(() => {
    if (isConfigured) {
      loadTodayEvents();
    }
  }, [isConfigured, loadTodayEvents]);

  // Encontrar la próxima actividad según la hora actual
  const nextEvent = useMemo(() => {
    const now = new Date();
    const currentTimeString = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}`;
    
    // Buscar el primer evento no completado que esté activo o próximo
    const activeEvents = todayEvents.filter((event: ChichiCalendarEvent) => !event.isCompleted);
    
    // Ordenar por hora de inicio
    const sortedEvents = activeEvents.sort((a: ChichiCalendarEvent, b: ChichiCalendarEvent) => a.startTime.localeCompare(b.startTime));
    
    // Encontrar el primer evento que aún no ha pasado
    return sortedEvents.find((event: ChichiCalendarEvent) => currentTimeString <= event.endTime);
  }, [todayEvents]);

  // Auto-scroll a la próxima actividad
  const scrollToNextEvent = useCallback(() => {
    if (nextEvent && eventRefs.current[nextEvent.id]) {
      const element = eventRefs.current[nextEvent.id];
      if (element) {
        element.scrollIntoView({
          behavior: 'smooth',
          block: 'center',
          inline: 'nearest'
        });
      }
    }
  }, [nextEvent]);

  // Auto-scroll al cargar
  useEffect(() => {
    if (nextEvent) {
      const timer = setTimeout(scrollToNextEvent, 500);
      return () => clearTimeout(timer);
    }
  }, [nextEvent, scrollToNextEvent]);

  // Manejar click en evento
  const handleEventClick = (eventId: string) => {
    const event = todayEvents.find(e => e.id === eventId);
    if (!event || event.isCompleted) return;

    // Marcar como completado y dar recompensa
    markEventCompleted(eventId);
    
    // Actualizar lista local
    setTodayEvents(prev => prev.map((e: ChichiCalendarEvent) => 
      e.id === eventId ? { ...e, isCompleted: true } : e
    ));

    soundPlayer.playTaskComplete();
    setCelebrationPhrase(getTaskCompletionPhrase());
    Logger.debug(`¡Actividad "${event.name}" completada! +${event.coins || 0} monedas`);
  };

  // Si no está configurado, mostrar mensaje
  if (!isConfigured) {
    return (
      <div className="h-dvh bg-gradient-to-br from-blue-50 via-purple-50 to-pink-50 flex items-center justify-center p-4">
        <div className="text-center max-w-md">
          <div className="text-6xl mb-4">📅</div>
          <h2 className="text-2xl font-bold text-gray-900 mb-4">
            Conecta tu Calendario
          </h2>
          <p className="text-gray-600 mb-6">
            Configura el calendario de tu hijo/a para mostrar sus actividades del día
          </p>
          <motion.button
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.95 }}
            onClick={() => setShowConfig(true)}
            className="bg-purple-600 text-white px-6 py-3 rounded-xl font-medium hover:bg-purple-700 transition-colors flex items-center gap-2 mx-auto"
          >
            <CalendarIcon size={20} />
            Configurar Calendario
          </motion.button>
        </div>

        <CalendarConfig
          isOpen={showConfig}
          onClose={() => setShowConfig(false)}
        />
      </div>
    );
  }

  if (loading || calendarState.loading) {
    return (
      <div className="h-dvh bg-gradient-to-br from-blue-50 via-purple-50 to-pink-50 flex items-center justify-center">
        <div className="text-center">
          <div className="text-6xl mb-4">📅</div>
          <div className="text-xl text-gray-600">Cargando actividades...</div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="h-dvh bg-gradient-to-br from-blue-50 via-purple-50 to-pink-50 flex items-center justify-center p-4">
        <div className="text-center max-w-md">
          <div className="text-6xl mb-4">⚠️</div>
          <h2 className="text-xl font-bold text-gray-900 mb-4">Error al cargar calendario</h2>
          <p className="text-gray-600 mb-6">{error}</p>
          <div className="flex gap-3 justify-center">
            <motion.button
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.95 }}
              onClick={loadTodayEvents}
              className="bg-purple-600 text-white px-4 py-2 rounded-lg"
            >
              Reintentar
            </motion.button>
            <motion.button
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.95 }}
              onClick={() => setShowConfig(true)}
              className="bg-gray-500 text-white px-4 py-2 rounded-lg"
            >
              Configurar
            </motion.button>
          </div>
        </div>

        <CalendarConfig
          isOpen={showConfig}
          onClose={() => setShowConfig(false)}
        />
      </div>
    );
  }

  return (
    <div className="h-dvh bg-gradient-to-br from-blue-50 via-purple-50 to-pink-50 flex flex-col overflow-hidden">
      {/* Header */}
      <motion.div
        initial={{ opacity: 0, y: -30 }}
        animate={{ opacity: 1, y: 0 }}
        className="bg-white rounded-b-3xl shadow-xl p-4 mb-4 flex-shrink-0"
      >
        <div className="flex items-center justify-between max-w-md mx-auto">
          {/* Avatar */}
          <div className="w-16 h-16 rounded-full bg-gradient-to-br from-purple-300 to-pink-300 border-4 border-white shadow-lg overflow-hidden">
            <div className="w-full h-full flex items-center justify-center text-3xl">
              👤
            </div>
          </div>

          {/* Monedas */}
          <motion.div 
            className="flex items-center gap-2 bg-gradient-to-r from-yellow-400 to-amber-500 rounded-full px-6 py-3 shadow-lg"
            whileHover={{ scale: 1.05 }}
          >
            <div className="text-3xl font-black text-white">
              {totalCoins} 🔥
            </div>
          </motion.div>

          {/* Botones */}
          <div className="flex gap-2">
            <motion.button
              whileHover={{ scale: 1.1 }}
              whileTap={{ scale: 0.9 }}
              onClick={() => setShowConfig(true)}
              className="p-3 bg-gray-500 rounded-full shadow-lg hover:bg-gray-600 transition-colors"
              title="Configurar Calendario"
            >
              <Settings size={20} className="text-white" />
            </motion.button>
            <motion.button
              whileHover={{ scale: 1.1 }}
              whileTap={{ scale: 0.9 }}
              onClick={() => navigate('/')}
              className="p-3 bg-purple-500 rounded-full shadow-lg hover:bg-purple-600 transition-colors"
              title="Ver como Tarjetas"
            >
              <LayoutGrid size={20} className="text-white" />
            </motion.button>
          </div>
        </div>
      </motion.div>

      {/* Timeline de eventos */}
      <div className="flex-1 overflow-y-auto smooth-scroll">
        <div className="max-w-3xl mx-auto px-4 pb-32 pt-4">
          {todayEvents.length === 0 ? (
            <div className="text-center py-16">
              <div className="text-6xl mb-4">🎉</div>
              <h3 className="text-xl font-bold text-gray-700 mb-2">
                ¡No hay más actividades hoy!
              </h3>
              <p className="text-gray-500">
                Buen trabajo completando tu día
              </p>
            </div>
          ) : (
            todayEvents.map((event: ChichiCalendarEvent, index: number) => {
              const position = index % 2 === 0 ? 'left' : 'right';
              const isNextEvent = nextEvent?.id === event.id;
              const showCurve = index < todayEvents.length - 1;

              return (
                <div 
                  key={event.id} 
                  ref={(el) => { eventRefs.current[event.id] = el; }}
                  className="relative timeline-task-card"
                >
                  <CalendarEventCard
                    event={event}
                    isNextEvent={isNextEvent}
                    onClick={() => handleEventClick(event.id)}
                    position={position}
                    index={index}
                  />

                  {showCurve && (
                    <div className="my-2">
                      <DashedCurve reverse={position === 'left'} height={100} />
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Bottom Navigation */}
      <motion.div
        initial={{ opacity: 0, y: 50 }}
        animate={{ opacity: 1, y: 0 }}
        className="fixed bottom-0 left-0 right-0 bg-white rounded-t-3xl shadow-2xl p-4 pb-[max(1rem,env(safe-area-inset-bottom))]"
      >
        <div className="flex justify-around items-center max-w-md mx-auto">
          <motion.button
            whileHover={{ scale: 1.1 }}
            whileTap={{ scale: 0.9 }}
            onClick={() => navigate('/')}
            className="p-4"
          >
            <Home size={32} className="text-gray-700" />
          </motion.button>
          <motion.button
            whileHover={{ scale: 1.1 }}
            whileTap={{ scale: 0.9 }}
            onClick={refreshEvents}
            className="p-4"
          >
            <CalendarIcon size={32} className="text-purple-600" />
          </motion.button>
          <motion.button
            whileHover={{ scale: 1.1 }}
            whileTap={{ scale: 0.9 }}
            className="p-4"
          >
            <Star size={32} className="text-gray-400" />
          </motion.button>
        </div>
      </motion.div>

      {/* Modal de configuración */}
      <CalendarConfig
        isOpen={showConfig}
        onClose={() => setShowConfig(false)}
      />

      <Celebration
        isVisible={celebrationPhrase !== null}
        onComplete={() => setCelebrationPhrase(null)}
        customPhrase={celebrationPhrase ?? undefined}
      />
    </div>
  );
};