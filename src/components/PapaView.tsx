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
import { LoadingState, ErrorState, EmptyState, IconButton } from './ui';
import { getTodayLocal } from '../utils/dateUtils';
import type { NewTaskForm } from '../models/interfaces';

// ============================================
// INTERFACES
// ============================================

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
  const [selectedDate, setSelectedDate] = useState<string>(getTodayLocal());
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

  const handleSaveTask = async (task: NewTaskForm) => {
    try {
      await createTaskMutation.mutateAsync(task);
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
      <div className="h-dvh bg-slate-50 flex items-center justify-center">
        <LoadingState message="Cargando línea de tiempo..." />
      </div>
    );
  }

  if (isError) {
    const errorMessage = timelineError instanceof Error ? timelineError.message : 'Error desconocido';
    return (
      <div className="h-dvh bg-slate-50 flex items-center justify-center p-6">
        <ErrorState
          title="No pudimos cargar la línea de tiempo"
          message={errorMessage}
          onRetry={() => queryClient.invalidateQueries({ queryKey: queryKeys.timelineByDate(selectedDate) })}
        />
      </div>
    );
  }

  // ============================================
  // RENDER PRINCIPAL
  // ============================================

  return (
    <div className="min-h-dvh bg-slate-50 p-4 pb-24 overflow-y-auto">
      <div className="max-w-2xl mx-auto">
        
        {/* ============================================ */}
        {/* HEADER MODERNO */}
        {/* ============================================ */}
        <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
          {/* Avatar + Título */}
          <div className="flex items-center gap-3">
            <div className="w-14 h-14 bg-yellow-400 rounded-full flex items-center justify-center text-3xl shadow-sm">
              👾
            </div>
            <div>
              <h1 className="text-slate-900 text-2xl font-bold tracking-tight">Horario</h1>
              <p className="text-slate-600 text-sm">Línea de tiempo de Chichi</p>
            </div>
          </div>
          
          {/* Coins Badge + Iconos */}
          <div className="flex items-center gap-2">
            <ProfileSwitcherButton />
            <div className="bg-white border border-slate-200 rounded-full px-4 min-h-11 flex items-center gap-2 shadow-sm">
              <span className="text-xl" aria-hidden="true">🪙</span>
              <span className="sr-only">Monedas:</span>
              <span className="text-slate-900 font-bold text-lg">{totalUserCoins}</span>
            </div>
            <IconButton
              label="Volver a tarjetas"
              onClick={() => { window.location.href = '/'; }}
              className="bg-white border border-slate-200 shadow-sm"
            >
              <Grid3x3 className="w-5 h-5" aria-hidden="true" />
            </IconButton>
            <IconButton
              label="Precios dinámicos"
              onClick={() => setShowPriceHistoryModal(true)}
              className="bg-white border border-slate-200 shadow-sm"
            >
              <TrendingUp className="w-5 h-5" aria-hidden="true" />
            </IconButton>
            <IconButton
              label="Aplicar castigo"
              onClick={() => setShowPunishmentModal(true)}
              className="bg-red-50 border border-red-200 text-red-700 hover:bg-red-100"
            >
              <span aria-hidden="true">⚡</span>
            </IconButton>
            <IconButton
              label="Administración"
              onClick={() => setShowAdminPanel(true)}
              className="bg-white border border-slate-200 shadow-sm"
            >
              <Settings className="w-5 h-5" aria-hidden="true" />
            </IconButton>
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
                aria-pressed={isSelected}
                onClick={() => selectDay(day.index)}
                className={`
                  flex-shrink-0 min-h-11 px-5 py-3 rounded-full font-semibold text-sm transition-colors min-w-[70px]
                  ${isSelected 
                    ? 'bg-indigo-600 text-white shadow-md' 
                    : hasActivity
                      ? 'bg-white text-slate-800 border border-slate-200 hover:bg-slate-100'
                      : 'bg-slate-100 text-slate-500 border border-slate-200'
                  }
                `}
              >
                <div className="text-center">
                  <div className="text-xs">{day.name}</div>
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
            <div className="bg-white rounded-2xl p-4 text-center shadow-sm border border-slate-200">
              <div className="text-3xl font-bold text-slate-900">{summary.taskCompletions}</div>
              <div className="text-xs text-slate-600 font-medium mt-1">✅ Tareas</div>
            </div>
            <div className="bg-white rounded-2xl p-4 text-center shadow-sm border border-slate-200">
              <div className="text-3xl font-bold text-slate-900">{summary.rewardRedemptions}</div>
              <div className="text-xs text-slate-600 font-medium mt-1">🎁 Premios</div>
            </div>
            <div className="bg-white rounded-2xl p-4 text-center shadow-sm border border-slate-200">
              <div className="text-3xl font-bold text-slate-900">+{summary.totalCoinsEarned}</div>
              <div className="text-xs text-slate-600 font-medium mt-1">💰 Ganadas</div>
            </div>
            <div className="bg-white rounded-2xl p-4 text-center shadow-sm border border-slate-200">
              <div className="text-3xl font-bold text-slate-900">-{summary.totalCoinsSpent}</div>
              <div className="text-xs text-slate-600 font-medium mt-1">💸 Gastadas</div>
            </div>
          </div>
        )}

        {/* ============================================ */}
        {/* TIMELINE DE ACTIVIDADES */}
        {/* ============================================ */}
        <div className="space-y-4">
          {loading ? (
            <LoadingState message="Cargando actividades..." />
          ) : timelineEvents.length === 0 ? (
            <EmptyState
              icon="🌟"
              title="Sin actividad aún"
              description={
                selectedDate === getTodayLocal()
                  ? '¡Las tareas completadas aparecerán aquí!'
                  : 'No hay registros para esta fecha.'
              }
              className="bg-white rounded-3xl border border-slate-200 shadow-sm"
            />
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
        type="button"
        aria-label="Crear nueva tarea"
        title="Crear nueva tarea"
        className="fixed bottom-[max(1.5rem,env(safe-area-inset-bottom))] right-4 sm:right-8 bg-indigo-600 text-white rounded-full p-5 shadow-xl hover:bg-indigo-700 transition-colors z-50"
        onClick={() => setShowCreateTaskModal(true)}
      >
        <Plus className="w-8 h-8" strokeWidth={3} aria-hidden="true" />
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
