import React, { useState, useMemo } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Settings, Plus, ThumbsUp, ThumbsDown, Grid3x3, TrendingUp } from 'lucide-react';
import { Logger } from '../utils/logger';
import { IconDisplay } from './IconDisplay';
import AdminPanel from './AdminPanel';
import CreateTaskModal from './CreateTaskModal';
import PriceHistoryModal from './PriceHistoryModal';
import { PunishmentModal } from './PunishmentModal';
import { useUserStats } from '../hooks/queries/useUserStats';
import { useTimelineByDate } from '../hooks/queries/useTimeline';
import { useCreateTask } from '../hooks/reactQuery';
import { queryKeys } from '../config/queryClient';
import { ProfileSwitcherButton } from './profile-switcher';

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
  const [showAdminPanel, setShowAdminPanel] = useState<boolean>(false);
  const [showCreateTaskModal, setShowCreateTaskModal] = useState<boolean>(false);
  const [showPriceHistoryModal, setShowPriceHistoryModal] = useState<boolean>(false);
  const [showPunishmentModal, setShowPunishmentModal] = useState<boolean>(false);

  // ============================================
  // REACT QUERY — única fuente de verdad
  // ============================================

  const queryClient = useQueryClient();

  const { data: userStats } = useUserStats();
  const totalUserCoins = userStats?.availableCoins ?? 0;

  const {
    data: timelineEvents = [],
    isLoading: loading,
    isError,
    error: timelineError,
  } = useTimelineByDate(selectedDate);

  // Resumen calculado del lado del cliente a partir del array plano
  const summary = useMemo(() => ({
    taskCompletions: timelineEvents.filter(e => e.type === 'task_complete').length,
    taskUncompletions: timelineEvents.filter(e => e.type === 'task_uncomplete').length,
    rewardRedemptions: timelineEvents.filter(e => e.type === 'reward_redemption').length,
    totalCoinsEarned: timelineEvents.filter(e => (e.coinsChange ?? 0) > 0).reduce((s, e) => s + (e.coinsChange ?? 0), 0),
    totalCoinsSpent: timelineEvents.filter(e => (e.coinsChange ?? 0) < 0).reduce((s, e) => s + Math.abs(e.coinsChange ?? 0), 0),
  }), [timelineEvents]);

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

  // ============================================
  // HANDLER PARA CREAR TAREA
  // ============================================

  const createTaskMutation = useCreateTask();

  const handleSaveTask = async (task: NewTask) => {
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      await createTaskMutation.mutateAsync(task as any);
    } catch (error) {
      Logger.error('Error creando tarea:', error);
      throw error;
    }
  };

  // ============================================
  // ESTADOS DE CARGA Y ERROR
  // ============================================

  if (loading && timelineEvents.length === 0) {
    return (
      <div className="h-screen bg-gradient-to-br from-purple-500 via-purple-400 to-blue-400 flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-16 w-16 border-4 border-white border-t-transparent mx-auto mb-4"></div>
          <p className="text-white text-xl font-semibold">Loading timeline...</p>
        </div>
      </div>
    );
  }

  if (isError) {
    const errorMessage = timelineError instanceof Error ? timelineError.message : 'Error desconocido';
    return (
      <div className="h-screen bg-gradient-to-br from-purple-500 via-purple-400 to-blue-400 flex items-center justify-center p-6">
        <div className="text-center bg-white/20 backdrop-blur-sm rounded-3xl p-8 shadow-2xl">
          <div className="text-7xl mb-4">⚠️</div>
          <h2 className="text-white text-2xl font-bold mb-2">Oops!</h2>
          <p className="text-purple-100 mb-6">{errorMessage}</p>
          <button 
            onClick={() => queryClient.invalidateQueries({ queryKey: queryKeys.timelineByDate(selectedDate) })}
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
            <ProfileSwitcherButton />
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
              onClick={() => setShowPriceHistoryModal(true)}
              className="bg-white/20 backdrop-blur-sm rounded-full p-3 shadow-lg hover:bg-white/30 transition-all"
              title="Precios dinámicos"
            >
              <TrendingUp className="w-5 h-5 text-white" />
            </button>
            <button
              onClick={() => setShowPunishmentModal(true)}
              className="p-2 bg-red-500/20 hover:bg-red-500/30 rounded-xl transition-all"
              title="Aplicar castigo"
            >
              ⚡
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
        {timelineEvents.length > 0 && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
            <div className="bg-white/20 backdrop-blur-sm rounded-2xl p-4 text-center shadow-lg border border-white/30">
              <div className="text-3xl font-bold text-white">{summary.taskCompletions}</div>
              <div className="text-xs text-purple-100 font-medium mt-1">✅ Tareas</div>
            </div>
            <div className="bg-white/20 backdrop-blur-sm rounded-2xl p-4 text-center shadow-lg border border-white/30">
              <div className="text-3xl font-bold text-white">{summary.rewardRedemptions}</div>
              <div className="text-xs text-purple-100 font-medium mt-1">🎁 Premios</div>
            </div>
            <div className="bg-white/20 backdrop-blur-sm rounded-2xl p-4 text-center shadow-lg border border-white/30">
              <div className="text-3xl font-bold text-white">+{summary.totalCoinsEarned}</div>
              <div className="text-xs text-purple-100 font-medium mt-1">💰 Ganadas</div>
            </div>
            <div className="bg-white/20 backdrop-blur-sm rounded-2xl p-4 text-center shadow-lg border border-white/30">
              <div className="text-3xl font-bold text-white">-{summary.totalCoinsSpent}</div>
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
          ) : timelineEvents.length === 0 ? (
            <div className="bg-white/20 backdrop-blur-sm rounded-3xl p-10 text-center shadow-lg border border-white/30">
              <div className="text-7xl mb-4">🌟</div>
              <p className="text-white text-xl font-bold mb-2">Sin actividad aún</p>
              <p className="text-purple-100 text-sm">
                {selectedDate === getLocalDateString()
                  ? '¡Las tareas completadas aparecerán aquí!'
                  : 'No hay registros para esta fecha.'
                }
              </p>
            </div>
          ) : (
            timelineEvents.map((event) => {
              const isComplete = event.type === 'task_complete';
              const isReward = event.type === 'reward_redemption';
              
              // Mapear difficulty feedback a emoji
              const getDifficultyIcon = () => {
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
                        {event.title}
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
          )}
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
      {/* MODAL HISTORIAL DE PRECIOS DINÁMICOS */}
      {/* ============================================ */}
      <PriceHistoryModal
        isOpen={showPriceHistoryModal}
        onClose={() => setShowPriceHistoryModal(false)}
      />

      {/* ============================================ */}
      {/* PANEL DE ADMINISTRACIÓN */}
      {/* ============================================ */}
      {showAdminPanel && (
        <div className="fixed inset-0 z-[9999] bg-white">
          <AdminPanel onClose={() => setShowAdminPanel(false)} />
        </div>
      )}

      {showPunishmentModal && (
        <PunishmentModal onClose={() => setShowPunishmentModal(false)} />
      )}
    </div>
  );
};

export default PapaView;
