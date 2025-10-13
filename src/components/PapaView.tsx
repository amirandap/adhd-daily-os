import React, { useState, useEffect } from 'react';
import { Settings, Plus, ThumbsUp, ThumbsDown, Grid3x3 } from 'lucide-react';
import { IconDisplay } from './IconDisplay';
import AdminPanel from './AdminPanel';
import CreateTaskModal from './CreateTaskModal';

// ============================================
// INTERFACES
// ============================================

interface NewTask {
  id: string;
  name: string;
  description: string;
  skill: string;
  coins: number;
  emoji: string;
  startTime: string;
  endTime: string;
  bonusTime: number;
  categoryId?: string;
}

interface TimelineEvent {
  id: number;
  type: 'task_complete' | 'task_uncomplete' | 'reward_redemption';
  emoji: string;
  difficultyEmoji?: string; // Emoji for difficulty feedback
  category?: string; // Task skill/category (e.g., "Habilidad social", "Rutina", etc.)
  title: string;
  subtitle?: string;
  hour: string;
  timestamp: string;
  coinsChange?: number;
  difficultyFeedback?: 'angry' | 'neutral' | 'happy';
}

interface TimelineSummary {
  totalEvents: number;
  taskCompletions: number;
  taskUncompletions: number;
  rewardRedemptions: number;
  totalCoinsEarned: number;
  totalCoinsSpent: number;
}

interface TimelineData {
  date: string;
  summary: TimelineSummary;
  events: TimelineEvent[];
}

interface WeekDay {
  name: string;
  label: string;
  index: number;
}

// ============================================
// COMPONENTE PRINCIPAL
// ============================================

export const PapaView: React.FC = () => {
  // Helper para obtener fecha local en formato YYYY-MM-DD (timezone-aware)
  const getLocalDateString = (date: Date = new Date()): string => {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  };

  // Estados
  const [selectedDate, setSelectedDate] = useState<string>(getLocalDateString());
  const [selectedDay, setSelectedDay] = useState<number>(new Date().getDay());
  const [timeline, setTimeline] = useState<TimelineData | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [showAdminPanel, setShowAdminPanel] = useState<boolean>(false);
  const [totalUserCoins, setTotalUserCoins] = useState<number>(0);
  const [showCreateTaskModal, setShowCreateTaskModal] = useState<boolean>(false);

  // ============================================
  // FETCH USER STATS (Balance Total de Monedas)
  // ============================================
  
  const fetchUserStats = async () => {
    try {
      const response = await fetch('http://localhost:3001/api/stats');
      if (!response.ok) throw new Error('Error fetching user stats');
      const stats = await response.json();
      setTotalUserCoins(stats.availableCoins || stats.totalCoins || 0);
    } catch (err) {
      console.error('Error fetching user stats:', err);
    }
  };

  // ============================================
  // FETCH TIMELINE
  // ============================================
  
  const fetchTimeline = async (date: string) => {
    setLoading(true);
    setError(null);
    try {
      const url = `http://localhost:3001/api/papa/timeline/${date}`;
      const response = await fetch(url);
      
      if (!response.ok) {
        throw new Error('Error al cargar timeline');
      }
      
      const data: TimelineData = await response.json();
      setTimeline(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error desconocido');
      console.error('Error fetching timeline:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchTimeline(selectedDate);
  }, [selectedDate]);

  // Cargar estadísticas del usuario al montar el componente
  useEffect(() => {
    fetchUserStats();
  }, []);

  // ============================================
  // DATOS DE DÍAS DE LA SEMANA
  // ============================================
  
  const weekDays: WeekDay[] = [
    { name: 'Sun', label: 'Dom', index: 0 },
    { name: 'Mon', label: 'Lun', index: 1 },
    { name: 'Tue', label: 'Mar', index: 2 },
    { name: 'Wed', label: 'Mié', index: 3 },
    { name: 'Thu', label: 'Jue', index: 4 },
    { name: 'Fri', label: 'Vie', index: 5 },
    { name: 'Sat', label: 'Sáb', index: 6 }
  ];

  // ============================================
  // FUNCIONES HELPER
  // ============================================
  
  const selectDay = (dayIndex: number) => {
    const today = new Date();
    const currentDay = today.getDay();
    const diff = dayIndex - currentDay;
    const newDate = new Date(today);
    newDate.setDate(today.getDate() + diff);
    // Usar la función helper para fecha local
    const dateString = getLocalDateString(newDate);
    setSelectedDate(dateString);
    setSelectedDay(dayIndex);
  };

  const dayHasActivity = (dayIndex: number): boolean => {
    const today = new Date().getDay();
    return dayIndex <= today;
  };

  const getCoinsChangeColor = (coins: number): string => {
    return coins > 0 ? 'text-green-600' : 'text-red-600';
  };

  // const calculateNetCoins = (): number => {
  //   if (!timeline?.summary) return 0;
  //   return timeline.summary.totalCoinsEarned - timeline.summary.totalCoinsSpent;
  // };

  // ============================================
  // HANDLER PARA CREAR TAREA
  // ============================================

  const handleSaveTask = async (task: NewTask) => {
    try {
      const response = await fetch('http://localhost:3001/api/tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(task)
      });

      if (!response.ok) throw new Error('Error al crear tarea');
      
      // Recargar datos después de crear
      await fetchTimeline(selectedDate);
      await fetchUserStats();
    } catch (error) {
      console.error('Error creando tarea:', error);
      throw error;
    }
  };

  // ============================================
  // ESTADOS DE CARGA Y ERROR
  // ============================================

  if (loading && !timeline) {
    return (
      <div className="h-screen bg-gradient-to-br from-purple-500 via-purple-400 to-blue-400 flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-16 w-16 border-4 border-white border-t-transparent mx-auto mb-4"></div>
          <p className="text-white text-xl font-semibold">Loading timeline...</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="h-screen bg-gradient-to-br from-purple-500 via-purple-400 to-blue-400 flex items-center justify-center p-6">
        <div className="text-center bg-white/20 backdrop-blur-sm rounded-3xl p-8 shadow-2xl">
          <div className="text-7xl mb-4">⚠️</div>
          <h2 className="text-white text-2xl font-bold mb-2">Oops!</h2>
          <p className="text-purple-100 mb-6">{error}</p>
          <button 
            onClick={() => fetchTimeline(selectedDate)}
            className="bg-white text-purple-600 px-6 py-3 rounded-full font-bold hover:bg-purple-50 transition-all shadow-lg hover:scale-105"
          >
            🔄 Reintentar
          </button>
        </div>
      </div>
    );
  }

  // ============================================
  // RENDER PRINCIPAL
  // ============================================

  return (
    <div className="min-h-screen bg-gradient-to-br from-purple-500 via-purple-400 to-blue-400 p-4 pb-24 overflow-y-auto">
      <div className="max-w-2xl mx-auto">
        
        {/* ============================================ */}
        {/* HEADER MODERNO */}
        {/* ============================================ */}
        <div className="flex items-center justify-between mb-6">
          {/* Avatar + Título */}
          <div className="flex items-center gap-3">
            <div className="w-14 h-14 bg-yellow-400 rounded-full flex items-center justify-center text-3xl shadow-lg ring-4 ring-white/30">
              👾
            </div>
            <div>
              <h1 className="text-white text-2xl font-bold tracking-tight">Schedule</h1>
              <p className="text-purple-100 text-sm">Chichi's Timeline</p>
            </div>
          </div>
          
          {/* Coins Badge + Iconos */}
          <div className="flex items-center gap-2">
            <div className="bg-white/20 backdrop-blur-sm rounded-full px-4 py-2 flex items-center gap-2 shadow-lg">
              <span className="text-xl">🪙</span>
              <span className="text-white font-bold text-lg">{totalUserCoins}</span>
            </div>
            <button 
              onClick={() => window.location.href = '/'}
              className="bg-white/20 backdrop-blur-sm rounded-full p-3 shadow-lg hover:bg-white/30 transition-all"
              title="Volver a tarjetas"
            >
              <Grid3x3 className="w-5 h-5 text-white" />
            </button>
            <button 
              onClick={() => setShowAdminPanel(true)}
              className="bg-white/20 backdrop-blur-sm rounded-full p-3 shadow-lg hover:bg-white/30 transition-all"
            >
              <Settings className="w-5 h-5 text-white" />
            </button>
          </div>
        </div>

        {/* ============================================ */}
        {/* SELECTOR DE DÍAS (CHIPS) */}
        {/* ============================================ */}
        <div className="flex gap-2 mb-6 overflow-x-auto pb-2 scrollbar-hide">
          {weekDays.map(day => {
            const isSelected = selectedDay === day.index;
            const hasActivity = dayHasActivity(day.index);
            
            return (
              <button
                key={day.index}
                onClick={() => selectDay(day.index)}
                className={`
                  flex-shrink-0 px-5 py-3 rounded-full font-semibold text-sm transition-all shadow-md min-w-[70px]
                  ${isSelected 
                    ? 'bg-white text-purple-600 scale-105 shadow-xl' 
                    : hasActivity
                      ? 'bg-white/40 text-white backdrop-blur-sm hover:bg-white/50'
                      : 'bg-white/20 text-purple-100 backdrop-blur-sm opacity-60'
                  }
                `}
              >
                <div className="text-center">
                  <div className="text-xs opacity-80">{day.name}</div>
                  <div className="font-bold">{day.label}</div>
                  {hasActivity && !isSelected && (
                    <div className="text-xs mt-0.5">✓</div>
                  )}
                  {isSelected && (
                    <div className="text-xs mt-0.5">◉</div>
                  )}
                </div>
              </button>
            );
          })}
        </div>

        {/* ============================================ */}
        {/* SUMMARY CARDS */}
        {/* ============================================ */}
        {timeline && timeline.summary && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
            <div className="bg-white/20 backdrop-blur-sm rounded-2xl p-4 text-center shadow-lg border border-white/30">
              <div className="text-3xl font-bold text-white">{timeline.summary.taskCompletions}</div>
              <div className="text-xs text-purple-100 font-medium mt-1">✅ Tareas</div>
            </div>
            <div className="bg-white/20 backdrop-blur-sm rounded-2xl p-4 text-center shadow-lg border border-white/30">
              <div className="text-3xl font-bold text-white">{timeline.summary.rewardRedemptions}</div>
              <div className="text-xs text-purple-100 font-medium mt-1">🎁 Premios</div>
            </div>
            <div className="bg-white/20 backdrop-blur-sm rounded-2xl p-4 text-center shadow-lg border border-white/30">
              <div className="text-3xl font-bold text-white">+{timeline.summary.totalCoinsEarned}</div>
              <div className="text-xs text-purple-100 font-medium mt-1">💰 Ganadas</div>
            </div>
            <div className="bg-white/20 backdrop-blur-sm rounded-2xl p-4 text-center shadow-lg border border-white/30">
              <div className="text-3xl font-bold text-white">-{timeline.summary.totalCoinsSpent}</div>
              <div className="text-xs text-purple-100 font-medium mt-1">💸 Gastadas</div>
            </div>
          </div>
        )}

        {/* ============================================ */}
        {/* TIMELINE DE ACTIVIDADES */}
        {/* ============================================ */}
        <div className="space-y-4">
          {loading ? (
            <div className="text-white text-center py-12">
              <div className="animate-spin rounded-full h-12 w-12 border-4 border-white border-t-transparent mx-auto mb-4"></div>
              <p className="text-lg font-medium">Cargando actividades...</p>
            </div>
          ) : timeline && timeline.events && timeline.events.length === 0 ? (
            <div className="bg-white/20 backdrop-blur-sm rounded-3xl p-10 text-center shadow-lg border border-white/30">
              <div className="text-7xl mb-4">🌟</div>
              <p className="text-white text-xl font-bold mb-2">Sin actividad aún</p>
              <p className="text-purple-100 text-sm">
                {selectedDate === new Date().toISOString().split('T')[0] 
                  ? '¡Las tareas completadas aparecerán aquí!'
                  : 'No hay registros para esta fecha.'
                }
              </p>
            </div>
          ) : timeline && timeline.events ? (
            timeline.events
              // Filter: Only show "Habilidad social" tasks if they're completed
              .filter((event) => {
                // Keep all reward redemptions
                if (event.type === 'reward_redemption') return true;
                
                // Keep all non-motivational tasks
                if (event.category !== 'Habilidad social') return true;
                
                // For "Habilidad social" tasks, only show if completed
                return event.type === 'task_complete';
              })
              .map((event) => {
              // Extraer solo el nombre del task (sin "Completó:" o "Descompletó:")
              const taskName = event.title.replace(/^(Completó|Descompletó|Canjeó):\s*/, '');
              const isComplete = event.type === 'task_complete';
              const isReward = event.type === 'reward_redemption';
              
              // Mapear difficulty feedback a emoji
              const getDifficultyIcon = () => {
                if (event.difficultyEmoji) {
                  return <span className="text-2xl">{event.difficultyEmoji}</span>;
                }
                // Fallback basado en difficultyFeedback
                if (event.difficultyFeedback === 'happy') {
                  return <span className="text-2xl">😊</span>;
                } else if (event.difficultyFeedback === 'neutral') {
                  return <span className="text-2xl">😐</span>;
                } else if (event.difficultyFeedback === 'angry') {
                  return <span className="text-2xl">😡</span>;
                }
                // Default thumbs up para completadas sin feedback
                return <ThumbsUp className="w-6 h-6 text-green-600" strokeWidth={2.5} />;
              };
              
              return (
                <div 
                  key={event.id}
                  className="bg-white rounded-3xl p-4 shadow-lg hover:shadow-xl transition-all"
                  style={{
                    boxShadow: '0 4px 14px rgba(0, 0, 0, 0.1), 0 0 0 1px rgba(0, 0, 0, 0.05)'
                  }}
                >
                  <div className="flex items-center gap-3">
                    {/* Icono de Acción (Difficulty Emoji o Thumbs) */}
                    {!isReward && (
                      <div className={`
                        w-12 h-12 rounded-2xl flex items-center justify-center flex-shrink-0
                        ${isComplete ? 'bg-green-100' : 'bg-red-100'}
                      `}>
                        {isComplete ? (
                          getDifficultyIcon()
                        ) : (
                          <ThumbsDown className="w-6 h-6 text-red-600" strokeWidth={2.5} />
                        )}
                      </div>
                    )}
                    
                    {/* Emoji del Task (grande) */}
                    <div className="flex-shrink-0">
                      <IconDisplay icon={event.emoji} size={48} />
                    </div>

                    {/* Contenido: Título del Task */}
                    <div className="flex-1 min-w-0">
                      <h3 className="font-bold text-gray-800 text-base leading-tight">
                        {taskName}
                      </h3>
                    </div>

                    {/* Hora y Monedas a la Derecha */}
                    <div className="text-right flex-shrink-0">
                      <div className="text-gray-500 text-sm font-medium mb-1">
                        {event.hour}
                      </div>
                      {event.coinsChange !== undefined && event.coinsChange !== null && (
                        <div className="flex items-center justify-end gap-1">
                          <span className="text-base">🪙</span>
                          <span className={`font-bold text-sm ${getCoinsChangeColor(event.coinsChange)}`}>
                            {event.coinsChange > 0 ? '+' : ''}{event.coinsChange}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          ) : null}
        </div>
      </div>

      {/* ============================================ */}
      {/* BOTÓN FLOTANTE: ADD NEW TASK */}
      {/* ============================================ */}
      <button
        className="fixed bottom-8 right-8 bg-gradient-to-r from-purple-600 to-pink-500 text-white rounded-full p-6 shadow-2xl hover:shadow-3xl hover:scale-110 transition-all z-50 ring-4 ring-white/30"
        onClick={() => setShowCreateTaskModal(true)}
      >
        <Plus className="w-8 h-8" strokeWidth={3} />
      </button>

      {/* ============================================ */}
      {/* MODAL CREAR TAREA */}
      {/* ============================================ */}
      {showCreateTaskModal && (
        <CreateTaskModal 
          isOpen={showCreateTaskModal}
          onClose={() => setShowCreateTaskModal(false)}
          onSave={handleSaveTask}
        />
      )}

      {/* ============================================ */}
      {/* PANEL DE ADMINISTRACIÓN */}
      {/* ============================================ */}
      {showAdminPanel && (
        <div className="fixed inset-0 z-[9999] bg-white">
          <AdminPanel onClose={() => setShowAdminPanel(false)} />
        </div>
      )}
    </div>
  );
};

export default PapaView;
