import React, { useState, useEffect } from 'react';
import { Plus, Edit2, Trash2, Save, X, ChevronDown, ChevronRight, Search, Home, CheckCircle, XCircle, Loader2 } from 'lucide-react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { PunishmentRepository } from '../core/services/api.service';
import type { Punishment } from '../models/interfaces';
import { useHomeAssistantConfig } from '../hooks/useHomeAssistantConfig';
import { environment } from '../core/config/environment';
import { Logger } from '../utils/logger';
import CreateTaskModal from './CreateTaskModal';
import CreateRewardModal from './CreateRewardModal';
import CreateCategoryModal from './CreateCategoryModal';
import { AccessTab } from './admin/AccessTab';
import { ApiService, ApiClient } from '../core/services/api.service';
import { useTasks, useRewards, useRewardCategories, useTaskCategories } from '../hooks/reactQuery';
import {
  useCreateTask,
  useUpdateTask,
  useDeleteTask,
  useCreateReward,
  useUpdateReward,
  useDeleteReward,
} from '../hooks/reactQuery';
import type { Task as APITask, Reward } from '../models/interfaces';

// Tipos locales basados en la API (extended from API Task)
// AdminPanel uses skillId and categoryId for legacy compatibility
type Task = APITask;

interface EditFormState {
  name?: string;
  description?: string;
  skill?: string;
  coins?: number;
  emoji?: string;
  startTime?: string;
  endTime?: string;
  bonusTime?: number;
  type?: string;
  cost?: number;
  categoryId?: string;
  dailyRedeemLimit?: number | null;
  weeklyRedeemLimit?: number | null;
  globalRedeemLimit?: number | null;
}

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
}

interface NewReward {
  id: string;
  name: string;
  type: string;
  cost: number;
  emoji: string;
  categoryId: string;
}

interface NewCategory {
  id: string;
  name: string;
  emoji: string;
  orderIndex: number;
  startHour: string | null;
  endHour: string | null;
}

interface AdminPanelProps {
  onClose?: () => void;
}

const AdminPanel: React.FC<AdminPanelProps> = ({ onClose }) => {
  const [activeTab, setActiveTab] = useState<'tasks' | 'rewards' | 'categories' | 'config' | 'history' | 'castigos' | 'access'>('tasks');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [expandedCategories, setExpandedCategories] = useState<Set<string>>(new Set());

  // ─── React Query: single source of truth ────────────────────────────
  const { data: tasks = [], isLoading: loadingTasks } = useTasks();
  const { data: rewards = [], isLoading: loadingRewards } = useRewards();
  const { data: categories = [], isLoading: loadingCategories } = useRewardCategories();
  const { data: taskCategories = [], isLoading: loadingTaskCategories } = useTaskCategories();
  const loading = loadingTasks || loadingRewards || loadingCategories || loadingTaskCategories;

  // ─── Mutations ──────────────────────────────────────────────────────
  const createTaskMutation = useCreateTask();
  const updateTaskMutation = useUpdateTask();
  const deleteTaskMutation = useDeleteTask();
  const createRewardMutation = useCreateReward();
  const updateRewardMutation = useUpdateReward();
  const deleteRewardMutation = useDeleteReward();

  // Estados para filtros
  const [taskSkillFilter, setTaskSkillFilter] = useState<string>('all');
  const [taskTypeFilter, setTaskTypeFilter] = useState<string>('all'); // 'all', 'rutinas', 'incentivos'
  const [rewardCategoryFilter, setRewardCategoryFilter] = useState<string>('all');

  // Estados para búsqueda
  const [taskSearchText, setTaskSearchText] = useState('');
  const [rewardSearchText, setRewardSearchText] = useState('');

  // Estados para modales
  const [showCreateTaskModal, setShowCreateTaskModal] = useState(false);
  const [showCreateRewardModal, setShowCreateRewardModal] = useState(false);
  const [showCreateCategoryModal, setShowCreateCategoryModal] = useState(false);

  // Estados para formularios de edición
  const [editForm, setEditForm] = useState<EditFormState>({});

  // TAREAS - Handlers
  const startEditTask = (task: Task) => {
    setEditingId(task.id);
    setEditForm({
      name: task.name,
      description: task.description,
      skill: task.skillId,
      coins: task.coins,
      emoji: task.emoji,
      startTime: task.startTime || '',
      endTime: task.endTime || '',
      bonusTime: task.bonusTime || 0,
      categoryId: task.taskTypeId || 'rutinas'
    });
  };

  const saveTask = async (taskId: string) => {
    try {
      await updateTaskMutation.mutateAsync({ taskId, updates: editForm });
      setEditingId(null);
      setEditForm({});
    } catch (error) {
      Logger.error('Error saving task:', error);
    }
  };

  const deleteTask = async (taskId: string) => {
    if (!confirm('¿Eliminar esta tarea permanentemente?')) return;

    try {
      await deleteTaskMutation.mutateAsync(taskId);
    } catch (error) {
      Logger.error('Error deleting task:', error);
    }
  };

  // RECOMPENSAS - Handlers
  const startEditReward = (reward: Reward) => {
    setEditingId(reward.id);
    setEditForm({
      name: reward.name,
      type: reward.rewardTypeId,
      cost: reward.cost,
      emoji: reward.emoji,
      categoryId: reward.timeSlotId || 'premios',
      dailyRedeemLimit: reward.dailyRedeemLimit ?? null,
      weeklyRedeemLimit: reward.weeklyRedeemLimit ?? null,
      globalRedeemLimit: reward.globalRedeemLimit ?? null,
    });
  };

  const saveReward = async (rewardId: string) => {
    try {
      await updateRewardMutation.mutateAsync({ rewardId, updates: editForm });
      setEditingId(null);
      setEditForm({});
    } catch (error) {
      Logger.error('Error saving reward:', error);
    }
  };

  const deleteReward = async (rewardId: string) => {
    if (!confirm('¿Eliminar esta recompensa permanentemente?')) return;

    try {
      await deleteRewardMutation.mutateAsync(rewardId);
    } catch (error) {
      Logger.error('Error deleting reward:', error);
    }
  };

  // CATEGORÍAS - Handlers
  const toggleCategory = (categoryId: string) => {
    const newExpanded = new Set(expandedCategories);
    if (newExpanded.has(categoryId)) {
      newExpanded.delete(categoryId);
    } else {
      newExpanded.add(categoryId);
    }
    setExpandedCategories(newExpanded);
  };

  const getCategoryRewards = (categoryId: string) => {
    return rewards.filter(r => r.timeSlotId === categoryId);
  };

  // Filtrar tareas por tipo (rutinas/incentivos)
  const typeFilteredTasks = taskTypeFilter === 'all'
    ? tasks
    : tasks.filter(t => t.taskTypeId === taskTypeFilter);

  // Filtrar tareas por skill
  const filteredTasks = taskSkillFilter === 'all' 
    ? typeFilteredTasks 
    : typeFilteredTasks.filter(t => t.skillId === taskSkillFilter);

  // Filtrar recompensas por categoría
  const filteredRewards = rewardCategoryFilter === 'all'
    ? rewards
    : rewards.filter(r => r.timeSlotId === rewardCategoryFilter);

  // Aplicar búsqueda de texto a tareas
  const searchedTasks = taskSearchText.trim()
    ? filteredTasks.filter(t => 
        t.name.toLowerCase().includes(taskSearchText.toLowerCase()) ||
        t.description.toLowerCase().includes(taskSearchText.toLowerCase())
      )
    : filteredTasks;

  // Aplicar búsqueda de texto a recompensas
  const searchedRewards = rewardSearchText.trim()
    ? filteredRewards.filter(r =>
        r.name.toLowerCase().includes(rewardSearchText.toLowerCase()) ||
        r.rewardTypeId?.toLowerCase().includes(rewardSearchText.toLowerCase())
      )
    : filteredRewards;

  // Obtener skills únicos
  const uniqueSkills = Array.from(new Set(tasks.map(t => t.skillId)));

  // Handlers para crear nuevos items
  const handleCreateTask = async (task: NewTask) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await createTaskMutation.mutateAsync(task as any);
  };

  const handleCreateReward = async (reward: NewReward) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await createRewardMutation.mutateAsync(reward as any);
  };

  const handleCreateCategory = async (category: NewCategory) => {
    await ApiService.RewardCategories.create(category);
    // TODO: Add useCreateRewardCategory mutation when needed
  };

  const getSkillColor = (skill: string): string => {
    const normalized = skill.toLowerCase();
    if (normalized.includes('rutina')) return 'bg-blue-50 border-blue-300 text-blue-900';
    if (normalized.includes('autonomía') || normalized.includes('autocuidado')) return 'bg-emerald-50 border-emerald-300 text-emerald-900';
    if (normalized.includes('autorregulación')) return 'bg-purple-50 border-purple-300 text-purple-900';
    if (normalized.includes('social') || normalized.includes('comunicación')) return 'bg-yellow-50 border-yellow-300 text-yellow-900';
    return 'bg-gray-50 border-gray-300 text-gray-900';
  };

  if (loading) {
    return (
      <div className="h-screen bg-gradient-to-br from-slate-50 to-slate-100 flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-indigo-600 mx-auto mb-4"></div>
          <div className="text-xl font-semibold text-indigo-800">Cargando panel admin...</div>
        </div>
      </div>
    );
  }

  return (
    <div className="h-screen bg-gradient-to-br from-slate-50 to-slate-100 flex flex-col overflow-hidden">
      {/* Header */}
      <div className="bg-white shadow-md px-6 py-4 flex-shrink-0">
        <div className="max-w-7xl mx-auto flex justify-between items-center">
          <div>
            <h1 className="text-2xl font-bold text-gray-800">⚙️ Panel de Administración</h1>
            <p className="text-sm text-gray-600">Gestiona tareas, recompensas y categorías</p>
          </div>
          {onClose && (
            <button
              onClick={onClose}
              className="bg-indigo-600 text-white px-4 py-2 rounded-lg hover:bg-indigo-700 transition-colors"
            >
              Volver
            </button>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div className="bg-white border-b border-gray-200 flex-shrink-0">
        <div className="max-w-7xl mx-auto px-6">
          <div className="flex gap-4">
            <button
              onClick={() => setActiveTab('tasks')}
              className={`px-4 py-3 font-medium border-b-2 transition-colors ${
                activeTab === 'tasks'
                  ? 'border-indigo-600 text-indigo-600'
                  : 'border-transparent text-gray-600 hover:text-gray-800'
              }`}
            >
              🎯 Tareas ({tasks.length})
            </button>
            <button
              onClick={() => setActiveTab('rewards')}
              className={`px-4 py-3 font-medium border-b-2 transition-colors ${
                activeTab === 'rewards'
                  ? 'border-indigo-600 text-indigo-600'
                  : 'border-transparent text-gray-600 hover:text-gray-800'
              }`}
            >
              🎁 Recompensas ({rewards.length})
            </button>
            <button
              onClick={() => setActiveTab('categories')}
              className={`px-4 py-3 font-medium border-b-2 transition-colors ${
                activeTab === 'categories'
                  ? 'border-indigo-600 text-indigo-600'
                  : 'border-transparent text-gray-600 hover:text-gray-800'
              }`}
            >
              🏷️ Categorías ({categories.length})
            </button>
            <button
              onClick={() => setActiveTab('config')}
              className={`px-4 py-3 font-medium border-b-2 transition-colors ${
                activeTab === 'config'
                  ? 'border-indigo-600 text-indigo-600'
                  : 'border-transparent text-gray-600 hover:text-gray-800'
              }`}
            >
              ⚙️ Configuración
            </button>
            <button
              onClick={() => setActiveTab('history')}
              className={`px-4 py-3 font-medium border-b-2 transition-colors ${
                activeTab === 'history'
                  ? 'border-indigo-600 text-indigo-600'
                  : 'border-transparent text-gray-600 hover:text-gray-800'
              }`}
            >
              📜 Historial
            </button>
            <button
              onClick={() => setActiveTab('castigos')}
              className={`px-4 py-3 font-medium border-b-2 transition-colors ${
                activeTab === 'castigos'
                  ? 'border-red-600 text-red-600'
                  : 'border-transparent text-gray-600 hover:text-gray-800'
              }`}
            >
              ⚡ Castigos
            </button>
            <button
              onClick={() => setActiveTab('access')}
              className={`px-4 py-3 font-medium border-b-2 transition-colors ${
                activeTab === 'access'
                  ? 'border-indigo-600 text-indigo-600'
                  : 'border-transparent text-gray-600 hover:text-gray-800'
              }`}
            >
              🔐 Accesos
            </button>
          </div>
        </div>
      </div>

      {/* Content Area */}
      <div className="flex-1 overflow-y-auto">
        <div className="max-w-7xl mx-auto px-6 py-6">
          {/* TAREAS TAB */}
          {activeTab === 'tasks' && (
            <div className="space-y-4">
              <div className="flex justify-between items-center mb-4">
                <h2 className="text-xl font-semibold text-gray-800">📋 Gestión de Tareas</h2>
                <button 
                  onClick={() => setShowCreateTaskModal(true)}
                  className="bg-green-600 text-white px-4 py-2 rounded-lg hover:bg-green-700 transition-colors flex items-center gap-2"
                >
                  <Plus size={20} />
                  Nueva Tarea
                </button>
              </div>

              {/* Barra de búsqueda */}
              <div className="relative">
                <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400" size={20} />
                <input
                  type="text"
                  value={taskSearchText}
                  onChange={(e) => setTaskSearchText(e.target.value)}
                  placeholder="Buscar por nombre o descripción..."
                  className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
                />
              </div>

              {/* Pills de Filtro por Tipo de Tarea (Rutinas/Incentivos) */}
              <div className="flex gap-2 flex-wrap mb-3">
                <button
                  onClick={() => setTaskTypeFilter('all')}
                  className={`px-4 py-2 rounded-full text-sm font-semibold transition-all shadow-sm ${
                    taskTypeFilter === 'all'
                      ? 'bg-gradient-to-r from-indigo-600 to-purple-600 text-white ring-2 ring-indigo-300'
                      : 'bg-white text-gray-700 border-2 border-gray-200 hover:border-indigo-300 hover:shadow-md'
                  }`}
                >
                  📚 Todas ({tasks.length})
                </button>
                <button
                  onClick={() => setTaskTypeFilter('rutinas')}
                  className={`px-4 py-2 rounded-full text-sm font-semibold transition-all shadow-sm ${
                    taskTypeFilter === 'rutinas'
                      ? 'bg-gradient-to-r from-blue-500 to-cyan-500 text-white ring-2 ring-blue-300'
                      : 'bg-white text-gray-700 border-2 border-gray-200 hover:border-blue-300 hover:shadow-md'
                  }`}
                >
                  🌅 Rutinas Diarias ({tasks.filter(t => (t.taskTypeId || 'rutinas') === 'rutinas').length})
                </button>
                <button
                  onClick={() => setTaskTypeFilter('incentivos')}
                  className={`px-4 py-2 rounded-full text-sm font-semibold transition-all shadow-sm ${
                    taskTypeFilter === 'incentivos'
                      ? 'bg-gradient-to-r from-amber-500 to-orange-500 text-white ring-2 ring-amber-300'
                      : 'bg-white text-gray-700 border-2 border-gray-200 hover:border-amber-300 hover:shadow-md'
                  }`}
                >
                  🎯 Tareas Incentivo ({tasks.filter(t => t.taskTypeId === 'incentivos').length})
                </button>
              </div>

              {/* Pills de Filtro por Habilidad */}
              <div className="flex gap-2 flex-wrap mb-4">
                <button
                  onClick={() => setTaskSkillFilter('all')}
                  className={`px-4 py-2 rounded-full text-sm font-medium transition-colors ${
                    taskSkillFilter === 'all'
                      ? 'bg-indigo-600 text-white'
                      : 'bg-gray-200 text-gray-700 hover:bg-gray-300'
                  }`}
                >
                  ✨ Todas ({typeFilteredTasks.length})
                </button>
                {uniqueSkills.map((skill) => {
                  const count = typeFilteredTasks.filter(t => t.skillId === skill).length;
                  const colorClass = getSkillColor(skill || '').split(' ')[0]; // Extraer solo el bg-color
                  return (
                    <button
                      key={skill}
                      onClick={() => setTaskSkillFilter(skill || '')}
                      className={`px-4 py-2 rounded-full text-sm font-medium transition-colors ${
                        taskSkillFilter === skill
                          ? colorClass + ' text-gray-900 ring-2 ring-offset-2 ring-indigo-500'
                          : 'bg-gray-200 text-gray-700 hover:bg-gray-300'
                      }`}
                    >
                      {skill} ({count})
                    </button>
                  );
                })}
              </div>

              {searchedTasks.map((task) => (
                <div
                  key={task.id}
                  className={`bg-white rounded-lg border-2 p-4 transition-all ${
                    editingId === task.id ? 'border-indigo-400 shadow-lg' : 'border-gray-200 hover:border-gray-300'
                  }`}
                >
                  {editingId === task.id ? (
                    // EDIT MODE
                    <div className="space-y-3">
                      <div className="grid grid-cols-3 gap-4">
                        <div>
                          <label className="block text-sm font-medium text-gray-700 mb-1">Emoji</label>
                          <input
                            type="text"
                            value={editForm.emoji}
                            onChange={(e) => setEditForm({ ...editForm, emoji: e.target.value })}
                            className="w-full border border-gray-300 rounded px-3 py-2 text-2xl text-center"
                            maxLength={2}
                          />
                        </div>
                        <div>
                          <label className="block text-sm font-medium text-gray-700 mb-1">Tipo de Tarea</label>
                          <select
                            value={editForm.categoryId || 'rutinas'}
                            onChange={(e) => setEditForm({ ...editForm, categoryId: e.target.value })}
                            className="w-full border border-gray-300 rounded px-3 py-2"
                          >
                            {taskCategories.map((cat) => (
                              <option key={cat.id} value={cat.id}>
                                {cat.emoji} {cat.name}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block text-sm font-medium text-gray-700 mb-1">Habilidad</label>
                          <select
                            value={editForm.skill}
                            onChange={(e) => setEditForm({ ...editForm, skill: e.target.value })}
                            className="w-full border border-gray-300 rounded px-3 py-2"
                          >
                            <option value="Rutina">💙 Rutina</option>
                            <option value="Autonomía">💚 Autonomía</option>
                            <option value="Autorregulación">💜 Autorregulación</option>
                            <option value="Habilidad social">💛 Habilidad social</option>
                            <option value="Responsabilidad">🎯 Responsabilidad</option>
                            <option value="Autocuidado">🧼 Autocuidado</option>
                            <option value="Comportamiento">😇 Comportamiento</option>
                            <option value="Ayuda">🏠 Ayuda</option>
                            <option value="Convivencia">🤗 Convivencia</option>
                            <option value="Orden">🛏️ Orden</option>
                          </select>
                        </div>
                      </div>

                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">Nombre</label>
                        <input
                          type="text"
                          value={editForm.name}
                          onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                          className="w-full border border-gray-300 rounded px-3 py-2"
                        />
                      </div>

                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">Descripción</label>
                        <textarea
                          value={editForm.description}
                          onChange={(e) => setEditForm({ ...editForm, description: e.target.value })}
                          className="w-full border border-gray-300 rounded px-3 py-2"
                          rows={2}
                        />
                      </div>

                      <div className="grid grid-cols-3 gap-4">
                        <div>
                          <label className="block text-sm font-medium text-gray-700 mb-1">Monedas 🪙</label>
                          <input
                            type="number"
                            value={editForm.coins}
                            onChange={(e) => setEditForm({ ...editForm, coins: parseInt(e.target.value) })}
                            className="w-full border border-gray-300 rounded px-3 py-2"
                            min={1}
                            max={50}
                          />
                        </div>
                        <div>
                          <label className="block text-sm font-medium text-gray-700 mb-1">Hora Inicio</label>
                          <input
                            type="time"
                            value={editForm.startTime}
                            onChange={(e) => setEditForm({ ...editForm, startTime: e.target.value })}
                            className="w-full border border-gray-300 rounded px-3 py-2"
                          />
                        </div>
                        <div>
                          <label className="block text-sm font-medium text-gray-700 mb-1">Hora Fin</label>
                          <input
                            type="time"
                            value={editForm.endTime}
                            onChange={(e) => setEditForm({ ...editForm, endTime: e.target.value })}
                            className="w-full border border-gray-300 rounded px-3 py-2"
                          />
                        </div>
                      </div>

                      <div className="flex gap-2 justify-end">
                        <button
                          onClick={() => {
                            setEditingId(null);
                            setEditForm({});
                          }}
                          className="px-4 py-2 bg-gray-200 text-gray-700 rounded hover:bg-gray-300 transition-colors flex items-center gap-2"
                        >
                          <X size={16} />
                          Cancelar
                        </button>
                        <button
                          onClick={() => saveTask(task.id)}
                          className="px-4 py-2 bg-indigo-600 text-white rounded hover:bg-indigo-700 transition-colors flex items-center gap-2"
                        >
                          <Save size={16} />
                          Guardar
                        </button>
                      </div>
                    </div>
                  ) : (
                    // VIEW MODE
                    <div className="flex items-start justify-between">
                      <div className="flex items-start gap-4">
                        <div className="text-4xl">{task.emoji}</div>
                        <div>
                          <h3 className="font-semibold text-lg text-gray-800">{task.name}</h3>
                          <p className="text-sm text-gray-600 mb-2">{task.description}</p>
                          <div className="flex gap-2 flex-wrap">
                            <span className={`px-3 py-1 rounded-full text-xs font-medium ${getSkillColor(task.skillId || '')}`}>
                              {task.skillId}
                            </span>
                            <span className="px-3 py-1 bg-amber-100 text-amber-800 rounded-full text-xs font-medium">
                              {task.coins} 🪙
                            </span>
                            {task.startTime && task.endTime && (
                              <span className="px-3 py-1 bg-blue-100 text-blue-800 rounded-full text-xs font-medium">
                                ⏰ {task.startTime} - {task.endTime}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                      <div className="flex gap-2">
                        <button
                          onClick={() => startEditTask(task)}
                          className="p-2 text-blue-600 hover:bg-blue-50 rounded transition-colors"
                          title="Editar"
                        >
                          <Edit2 size={18} />
                        </button>
                        <button
                          onClick={() => deleteTask(task.id)}
                          className="p-2 text-red-600 hover:bg-red-50 rounded transition-colors"
                          title="Eliminar"
                        >
                          <Trash2 size={18} />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ))}

              {searchedTasks.length === 0 && tasks.length > 0 && (
                <div className="text-center py-12 bg-white rounded-lg border-2 border-dashed border-gray-300">
                  <div className="text-4xl mb-2">🔍</div>
                  <p className="text-gray-600">
                    {taskSearchText 
                      ? 'No se encontraron tareas con ese criterio de búsqueda'
                      : 'No hay tareas en esta categoría'
                    }
                  </p>
                  <button 
                    onClick={() => {
                      setTaskSkillFilter('all');
                      setTaskSearchText('');
                    }}
                    className="mt-4 text-indigo-600 hover:text-indigo-700 font-medium"
                  >
                    Limpiar filtros
                  </button>
                </div>
              )}

              {tasks.length === 0 && (
                <div className="text-center py-12 bg-white rounded-lg border-2 border-dashed border-gray-300">
                  <div className="text-4xl mb-2">📋</div>
                  <p className="text-gray-600">No hay tareas configuradas</p>
                  <button 
                    onClick={() => setShowCreateTaskModal(true)}
                    className="mt-4 bg-green-600 text-white px-6 py-2 rounded-lg hover:bg-green-700 transition-colors"
                  >
                    Crear primera tarea
                  </button>
                </div>
              )}
            </div>
          )}

          {/* RECOMPENSAS TAB */}
          {activeTab === 'rewards' && (
            <div className="space-y-4">
              <div className="flex justify-between items-center mb-4">
                <h2 className="text-xl font-semibold text-gray-800">🎁 Gestión de Recompensas</h2>
                <button 
                  onClick={() => setShowCreateRewardModal(true)}
                  className="bg-green-600 text-white px-4 py-2 rounded-lg hover:bg-green-700 transition-colors flex items-center gap-2"
                >
                  <Plus size={20} />
                  Nueva Recompensa
                </button>
              </div>

              {/* Barra de búsqueda */}
              <div className="relative">
                <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400" size={20} />
                <input
                  type="text"
                  value={rewardSearchText}
                  onChange={(e) => setRewardSearchText(e.target.value)}
                  placeholder="Buscar por nombre o tipo..."
                  className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-purple-500 focus:border-transparent"
                />
              </div>

              {/* Pills de Filtro */}
              <div className="flex gap-2 flex-wrap mb-4">
                <button
                  onClick={() => setRewardCategoryFilter('all')}
                  className={`px-4 py-2 rounded-full text-sm font-medium transition-colors ${
                    rewardCategoryFilter === 'all'
                      ? 'bg-indigo-600 text-white'
                      : 'bg-gray-200 text-gray-700 hover:bg-gray-300'
                  }`}
                >
                  ✨ Todas ({rewards.length})
                </button>
                {categories.map((category) => {
                  const count = getCategoryRewards(category.id).length;
                  return (
                    <button
                      key={category.id}
                      onClick={() => setRewardCategoryFilter(category.id)}
                      className={`px-4 py-2 rounded-full text-sm font-medium transition-colors ${
                        rewardCategoryFilter === category.id
                          ? 'bg-purple-600 text-white ring-2 ring-offset-2 ring-purple-500'
                          : 'bg-gray-200 text-gray-700 hover:bg-gray-300'
                      }`}
                    >
                      {category.emoji} {category.name} ({count})
                    </button>
                  );
                })}
              </div>

              {searchedRewards.map((reward) => (
                <div
                  key={reward.id}
                  className={`bg-white rounded-lg border-2 p-4 transition-all ${
                    editingId === reward.id ? 'border-indigo-400 shadow-lg' : 'border-gray-200 hover:border-gray-300'
                  }`}
                >
                  {editingId === reward.id ? (
                    // EDIT MODE
                    <div className="space-y-3">
                      <div className="grid grid-cols-2 gap-4">
                        <div>
                          <label className="block text-sm font-medium text-gray-700 mb-1">Emoji</label>
                          <input
                            type="text"
                            value={editForm.emoji}
                            onChange={(e) => setEditForm({ ...editForm, emoji: e.target.value })}
                            className="w-full border border-gray-300 rounded px-3 py-2 text-2xl text-center"
                            maxLength={2}
                          />
                        </div>
                        <div>
                          <label className="block text-sm font-medium text-gray-700 mb-1">Costo 🪙</label>
                          <input
                            type="number"
                            value={editForm.cost}
                            onChange={(e) => setEditForm({ ...editForm, cost: parseInt(e.target.value) })}
                            className="w-full border border-gray-300 rounded px-3 py-2"
                            min={1}
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">Nombre</label>
                        <input
                          type="text"
                          value={editForm.name}
                          onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                          className="w-full border border-gray-300 rounded px-3 py-2"
                        />
                      </div>

                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">Categoría</label>
                        <select
                          value={editForm.categoryId || 'premios'}
                          onChange={(e) => setEditForm({ 
                            ...editForm, 
                            categoryId: e.target.value
                          })}
                          className="w-full border border-gray-300 rounded px-3 py-2"
                        >
                          {categories.map((cat) => (
                            <option key={cat.id} value={cat.id}>
                              {cat.emoji} {cat.name}
                            </option>
                          ))}
                        </select>
                      </div>

                      {/* Límites de canje */}
                      <div className="border border-orange-200 rounded-lg p-3 bg-orange-50">
                        <p className="text-xs font-semibold text-orange-700 mb-2">🔒 Límites de canje (vacío = sin límite)</p>
                        <div className="grid grid-cols-3 gap-2">
                          <div>
                            <label className="block text-xs text-gray-600 mb-1">Por día</label>
                            <input
                              type="number"
                              value={editForm.dailyRedeemLimit ?? ''}
                              onChange={(e) => setEditForm({ ...editForm, dailyRedeemLimit: e.target.value === '' ? null : parseInt(e.target.value) })}
                              className="w-full border border-gray-300 rounded px-2 py-1 text-sm"
                              min={1}
                              placeholder="∞"
                            />
                          </div>
                          <div>
                            <label className="block text-xs text-gray-600 mb-1">Por semana</label>
                            <input
                              type="number"
                              value={editForm.weeklyRedeemLimit ?? ''}
                              onChange={(e) => setEditForm({ ...editForm, weeklyRedeemLimit: e.target.value === '' ? null : parseInt(e.target.value) })}
                              className="w-full border border-gray-300 rounded px-2 py-1 text-sm"
                              min={1}
                              placeholder="∞"
                            />
                          </div>
                          <div>
                            <label className="block text-xs text-gray-600 mb-1">Global</label>
                            <input
                              type="number"
                              value={editForm.globalRedeemLimit ?? ''}
                              onChange={(e) => setEditForm({ ...editForm, globalRedeemLimit: e.target.value === '' ? null : parseInt(e.target.value) })}
                              className="w-full border border-gray-300 rounded px-2 py-1 text-sm"
                              min={1}
                              placeholder="∞"
                            />
                          </div>
                        </div>
                      </div>

                      <div className="flex gap-2 justify-end">
                        <button
                          onClick={() => {
                            setEditingId(null);
                            setEditForm({});
                          }}
                          className="px-4 py-2 bg-gray-200 text-gray-700 rounded hover:bg-gray-300 transition-colors flex items-center gap-2"
                        >
                          <X size={16} />
                          Cancelar
                        </button>
                        <button
                          onClick={() => saveReward(reward.id)}
                          className="px-4 py-2 bg-indigo-600 text-white rounded hover:bg-indigo-700 transition-colors flex items-center gap-2"
                        >
                          <Save size={16} />
                          Guardar
                        </button>
                      </div>
                    </div>
                  ) : (
                    // VIEW MODE
                    <div className="flex items-start justify-between">
                      <div className="flex items-start gap-4">
                        <div className="text-4xl">{reward.emoji}</div>
                        <div>
                          <h3 className="font-semibold text-lg text-gray-800">{reward.name}</h3>
                          <p className="text-sm text-gray-600 mb-2">{reward.rewardTypeId}</p>
                          <div className="flex gap-2 flex-wrap">
                            <span className="px-3 py-1 bg-purple-100 text-purple-800 rounded-full text-xs font-medium">
                              {reward.cost} 🪙
                            </span>
                            {reward.timeSlotId && (
                              <span className="px-3 py-1 bg-gray-100 text-gray-700 rounded-full text-xs font-medium">
                                {reward.timeSlotId}
                              </span>
                            )}
                            {reward.dailyRedeemLimit != null && (
                              <span className="px-3 py-1 bg-orange-100 text-orange-700 rounded-full text-xs font-medium" title="Límite diario">
                                🔒 {reward.dailyRedeemLimit}×/día
                              </span>
                            )}
                            {reward.weeklyRedeemLimit != null && (
                              <span className="px-3 py-1 bg-yellow-100 text-yellow-700 rounded-full text-xs font-medium" title="Límite semanal">
                                📅 {reward.weeklyRedeemLimit}×/sem
                              </span>
                            )}
                            {reward.globalRedeemLimit != null && (
                              <span className="px-3 py-1 bg-red-100 text-red-700 rounded-full text-xs font-medium" title="Límite global">
                                ⛔ {reward.globalRedeemLimit}×total
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                      <div className="flex gap-2">
                        <button
                          onClick={() => startEditReward(reward)}
                          className="p-2 text-blue-600 hover:bg-blue-50 rounded transition-colors"
                          title="Editar"
                        >
                          <Edit2 size={18} />
                        </button>
                        <button
                          onClick={() => deleteReward(reward.id)}
                          className="p-2 text-red-600 hover:bg-red-50 rounded transition-colors"
                          title="Eliminar"
                        >
                          <Trash2 size={18} />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ))}

              {searchedRewards.length === 0 && rewards.length > 0 && (
                <div className="text-center py-12 bg-white rounded-lg border-2 border-dashed border-gray-300">
                  <div className="text-4xl mb-2">🔍</div>
                  <p className="text-gray-600">
                    {rewardSearchText
                      ? 'No se encontraron recompensas con ese criterio de búsqueda'
                      : 'No hay recompensas en esta categoría'
                    }
                  </p>
                  <button 
                    onClick={() => {
                      setRewardCategoryFilter('all');
                      setRewardSearchText('');
                    }}
                    className="mt-4 text-indigo-600 hover:text-indigo-700 font-medium"
                  >
                    Limpiar filtros
                  </button>
                </div>
              )}

              {rewards.length === 0 && (
                <div className="text-center py-12 bg-white rounded-lg border-2 border-dashed border-gray-300">
                  <div className="text-4xl mb-2">🎁</div>
                  <p className="text-gray-600">No hay recompensas configuradas</p>
                  <button 
                    onClick={() => setShowCreateRewardModal(true)}
                    className="mt-4 bg-green-600 text-white px-6 py-2 rounded-lg hover:bg-green-700 transition-colors"
                  >
                    Crear primera recompensa
                  </button>
                </div>
              )}
            </div>
          )}

          {/* CATEGORÍAS TAB */}
          {activeTab === 'categories' && (
            <div className="space-y-4">
              <div className="flex justify-between items-center mb-4">
                <h2 className="text-xl font-semibold text-gray-800">🏷️ Categorías de Recompensas</h2>
                <button 
                  onClick={() => setShowCreateCategoryModal(true)}
                  className="bg-green-600 text-white px-4 py-2 rounded-lg hover:bg-green-700 transition-colors flex items-center gap-2"
                >
                  <Plus size={20} />
                  Nueva Categoría
                </button>
              </div>

              {categories.map((category) => {
                const categoryRewards = getCategoryRewards(category.id);
                const isExpanded = expandedCategories.has(category.id);

                return (
                  <div
                    key={category.id}
                    className="bg-white rounded-lg border-2 border-gray-200 overflow-hidden"
                  >
                    <div
                      className="p-4 cursor-pointer hover:bg-gray-50 transition-colors"
                      onClick={() => toggleCategory(category.id)}
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-4">
                          <div className="text-3xl">{category.emoji}</div>
                          <div>
                            <h3 className="font-semibold text-lg text-gray-800">{category.name}</h3>
                            <p className="text-sm text-gray-600">
                              {categoryRewards.length} recompensa{categoryRewards.length !== 1 ? 's' : ''}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-3">
                          {category.id !== 'premios' && (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                // TODO: Delete category
                              }}
                              className="p-2 text-red-600 hover:bg-red-50 rounded transition-colors"
                              title="Eliminar categoría"
                            >
                              <Trash2 size={18} />
                            </button>
                          )}
                          {isExpanded ? <ChevronDown size={20} /> : <ChevronRight size={20} />}
                        </div>
                      </div>
                    </div>

                    {isExpanded && categoryRewards.length > 0 && (
                      <div className="border-t border-gray-200 bg-gray-50 p-4">
                        <div className="space-y-2">
                          {categoryRewards.map((reward) => (
                            <div
                              key={reward.id}
                              className="flex items-center justify-between bg-white p-3 rounded border border-gray-200"
                            >
                              <div className="flex items-center gap-3">
                                <span className="text-2xl">{reward.emoji}</span>
                                <div>
                                  <div className="font-medium text-gray-800">{reward.name}</div>
                                  <div className="text-sm text-gray-600">{reward.rewardTypeId}</div>
                                </div>
                              </div>
                              <span className="px-3 py-1 bg-purple-100 text-purple-800 rounded-full text-sm font-medium">
                                {reward.cost} 🪙
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}

              {categories.length === 0 && (
                <div className="text-center py-12 bg-white rounded-lg border-2 border-dashed border-gray-300">
                  <div className="text-4xl mb-2">🏷️</div>
                  <p className="text-gray-600">No hay categorías configuradas</p>
                  <button 
                    onClick={() => setShowCreateCategoryModal(true)}
                    className="mt-4 bg-green-600 text-white px-6 py-2 rounded-lg hover:bg-green-700 transition-colors"
                  >
                    Crear primera categoría
                  </button>
                </div>
              )}
            </div>
          )}

          {/* CONFIG TAB */}
          {activeTab === 'config' && <HAConfigPanel />}

          {/* HISTORIAL TAB */}
          {activeTab === 'history' && <ActivityHistoryPanel />}

          {/* CASTIGOS TAB */}
          {activeTab === 'castigos' && <CastigosTab />}

          {activeTab === 'access' && <AccessTab />}
        </div>
      </div>

      {/* Modales */}
      <CreateTaskModal
        isOpen={showCreateTaskModal}
        onClose={() => setShowCreateTaskModal(false)}
        onSave={handleCreateTask}
        taskCategories={taskCategories}
      />
      <CreateRewardModal
        isOpen={showCreateRewardModal}
        onClose={() => setShowCreateRewardModal(false)}
        onSave={handleCreateReward}
        categories={categories}
      />
      <CreateCategoryModal
        isOpen={showCreateCategoryModal}
        onClose={() => setShowCreateCategoryModal(false)}
        onSave={handleCreateCategory}
      />
    </div>
  );
};

// ─── Castigos Tab ─────────────────────────────────────────────────────────────

function CastigosTab() {
  const queryClient = useQueryClient();
  const { data: punishments = [], isLoading } = useQuery({
    queryKey: ['punishments'],
    queryFn: PunishmentRepository.getAll,
  });

  const createMutation = useMutation({
    mutationFn: (p: Partial<Punishment>) => PunishmentRepository.create(p),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['punishments'] }),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => PunishmentRepository.delete(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['punishments'] }),
  });

  const [newP, setNewP] = useState<Partial<Punishment>>({ name: '', emoji: '⚠️', cost: 5, description: '' });

  const handleCreate = async () => {
    if (!newP.name || !newP.cost) return;
    await createMutation.mutateAsync(newP);
    setNewP({ name: '', emoji: '⚠️', cost: 5, description: '' });
  };

  if (isLoading) return <div className="p-8 text-center text-gray-400">Cargando castigos...</div>;

  return (
    <div className="space-y-4">
      {/* Create form */}
      <div className="bg-red-50 rounded-2xl p-4 border border-red-100">
        <h3 className="font-semibold text-red-700 mb-3 text-sm">➕ Nuevo castigo</h3>
        <div className="grid grid-cols-2 gap-2 mb-2">
          <input
            className="col-span-2 border border-gray-200 rounded-xl px-3 py-2 text-sm"
            placeholder="Nombre"
            value={newP.name ?? ''}
            onChange={e => setNewP(p => ({ ...p, name: e.target.value }))}
          />
          <input
            className="border border-gray-200 rounded-xl px-3 py-2 text-sm"
            placeholder="Emoji"
            value={newP.emoji ?? ''}
            onChange={e => setNewP(p => ({ ...p, emoji: e.target.value }))}
          />
          <input
            type="number"
            className="border border-gray-200 rounded-xl px-3 py-2 text-sm"
            placeholder="Costo (🪙)"
            value={newP.cost ?? 5}
            onChange={e => setNewP(p => ({ ...p, cost: parseInt(e.target.value) || 0 }))}
          />
          <input
            className="col-span-2 border border-gray-200 rounded-xl px-3 py-2 text-sm"
            placeholder="Descripción (opcional)"
            value={newP.description ?? ''}
            onChange={e => setNewP(p => ({ ...p, description: e.target.value }))}
          />
        </div>
        <button
          onClick={handleCreate}
          disabled={createMutation.isPending}
          className="w-full bg-red-500 hover:bg-red-600 text-white rounded-xl py-2 text-sm font-semibold transition-all disabled:opacity-50"
        >
          {createMutation.isPending ? '...' : '+ Crear castigo'}
        </button>
      </div>

      {/* List */}
      {punishments.map(p => (
        <div key={p.id} className="flex items-center gap-3 bg-white border border-gray-100 rounded-2xl p-4 shadow-sm">
          <span className="text-2xl">{p.emoji}</span>
          <div className="flex-1 min-w-0">
            <div className="font-semibold text-gray-800 text-sm">{p.name}</div>
            <div className="text-red-600 text-xs font-medium">-{p.cost} 🪙</div>
            {p.description && <div className="text-gray-400 text-xs truncate">{p.description}</div>}
          </div>
          <button
            onClick={() => deleteMutation.mutate(p.id)}
            disabled={deleteMutation.isPending}
            className="text-gray-400 hover:text-red-500 text-lg transition-colors"
          >
            🗑️
          </button>
        </div>
      ))}
    </div>
  );
}

// ─── Home Assistant Config Panel ─────────────────────────────────────────────

function HAConfigPanel() {
  const { config, updateConfig, testing, testResult, testConnection } = useHomeAssistantConfig();

  // ─── Env-suggested URLs (from server .env) ───────────────────────────────
  const [envUrls, setEnvUrls] = useState<{ internalUrl: string | null; externalUrl: string | null; token: string | null } | null>(null);
  const suggestedUrl = envUrls?.internalUrl || envUrls?.externalUrl || null;

  useEffect(() => {
    fetch(`${environment.apiUrl}/api/monitoring/homeassistant/env-urls`, {
      headers: { 'x-api-key': import.meta.env.VITE_API_KEY || '' },
    })
      .then(r => r.json())
      .then((d: { internalUrl: string | null; externalUrl: string | null; token: string | null }) => {
        setEnvUrls(d);
        // Auto-apply if browser config is blank or still has the old homeassistant.local default
        const url = d.internalUrl || d.externalUrl;
        const token = d.token;
        if (url && token) {
          const currentConfig = JSON.parse(localStorage.getItem('ha_browser_config') || '{}');
          const isDefault = !currentConfig.url || currentConfig.url === 'http://homeassistant.local:8123';
          if (isDefault) {
            updateConfig({ url, token, enabled: true });
          }
        }
      })
      .catch(() => {/* silently ignore */});
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ─── Server-side HA network mode ─────────────────────────────────────────
  const [haNetworkMode, setHaNetworkMode] = useState<'internal' | 'external' | 'auto' | null>(null);
  const [haModeLoading, setHaModeLoading] = useState(false);

  useEffect(() => {
    fetch(`${environment.apiUrl}/api/monitoring/homeassistant/network-mode`, {
      headers: { 'x-api-key': import.meta.env.VITE_API_KEY || '' },
    })
      .then(r => r.json())
      .then((d: { networkMode: 'internal' | 'external' | 'auto' }) => setHaNetworkMode(d.networkMode))
      .catch(() => {/* silently ignore */});
  }, []);

  const changeHaNetworkMode = async (mode: 'internal' | 'external' | 'auto') => {
    setHaModeLoading(true);
    try {
      await fetch(`${environment.apiUrl}/api/monitoring/homeassistant/network-mode`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': import.meta.env.VITE_API_KEY || '',
        },
        body: JSON.stringify({ mode }),
      });
      setHaNetworkMode(mode);
    } finally {
      setHaModeLoading(false);
    }
  };

  // ─── WhatsApp Scheduler toggle ────────────────────────────────────────────
  const [waEnabled, setWaEnabled] = useState<boolean | null>(null);
  const [waLoading, setWaLoading] = useState(false);
  const [waError, setWaError] = useState<string | null>(null);

  useEffect(() => {
    fetch(`${environment.apiUrl}/api/supermercado/stages/scheduler-config`, {
      headers: { 'x-api-key': import.meta.env.VITE_API_KEY || '' },
    })
      .then(r => r.json())
      .then((d: { whatsappEnabled: boolean }) => setWaEnabled(d.whatsappEnabled))
      .catch(() => setWaError('No se pudo leer el estado'));
  }, []);

  const toggleWhatsapp = async () => {
    if (waEnabled === null) return;
    setWaLoading(true);
    setWaError(null);
    try {
      const next = !waEnabled;
      const res = await fetch(`${environment.apiUrl}/api/supermercado/stages/scheduler-config`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': import.meta.env.VITE_API_KEY || '',
        },
        body: JSON.stringify({ whatsappEnabled: next }),
      });
      if (!res.ok) throw new Error(`Error ${res.status}`);
      setWaEnabled(next);
    } catch (e) {
      setWaError(e instanceof Error ? e.message : 'Error');
    } finally {
      setWaLoading(false);
    }
  };

  return (
    <div className="max-w-xl mx-auto space-y-6">
      <div className="bg-white rounded-xl border border-gray-200 p-6 shadow-sm">
        <div className="flex items-center gap-3 mb-6">
          <Home size={24} className="text-indigo-600" />
          <div>
            <h2 className="text-lg font-semibold text-gray-800">Home Assistant</h2>
            <p className="text-sm text-gray-500">
              El navegador llama a HA directamente — funciona en la red local
            </p>
          </div>
        </div>

        {/* Toggle enable */}
        <div className="flex items-center justify-between p-4 bg-gray-50 rounded-lg mb-4">
          <div>
            <p className="font-medium text-gray-800">Activar integración</p>
            <p className="text-xs text-gray-500">Al canjear un premio con acción HA, el browser la ejecuta</p>
          </div>
          <button
            onClick={() => updateConfig({ enabled: !config.enabled })}
            className={`relative inline-flex h-7 w-12 items-center rounded-full transition-colors ${
              config.enabled ? 'bg-indigo-600' : 'bg-gray-300'
            }`}
          >
            <span
              className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                config.enabled ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </button>
        </div>

        {/* URL */}
        <div className="mb-4">
          <label className="block text-sm font-medium text-gray-700 mb-1">
            URL de Home Assistant
          </label>
          {suggestedUrl && config.url !== suggestedUrl && (
            <div className="flex items-center gap-2 mb-2 p-2 bg-blue-50 border border-blue-200 rounded-lg">
              <span className="text-xs text-blue-700 flex-1">
                💡 Sugerido desde .env: <code className="font-mono">{suggestedUrl}</code>
              </span>
              <button
                onClick={() => updateConfig({ url: suggestedUrl, ...(envUrls?.token ? { token: envUrls.token } : {}) })}
                className="text-xs font-medium text-blue-600 hover:text-blue-800 whitespace-nowrap"
              >
                Usar esta URL
              </button>
            </div>
          )}
          <input
            type="url"
            value={config.url}
            onChange={e => updateConfig({ url: e.target.value })}
            placeholder={suggestedUrl || 'https://home.example.com'}
            className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 focus:border-transparent outline-none font-mono"
          />
          <p className="text-xs text-gray-400 mt-1">
            El <strong>navegador</strong> llama a esta URL — debe ser accesible desde la red local (ej: <code className="bg-gray-100 px-0.5 rounded">https://home.example.com</code>)
          </p>
        </div>

        {/* Token */}
        <div className="mb-5">
          <label className="block text-sm font-medium text-gray-700 mb-1">
            Long-Lived Access Token
          </label>
          <textarea
            value={config.token}
            onChange={e => updateConfig({ token: e.target.value })}
            placeholder="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
            rows={3}
            className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 focus:border-transparent outline-none font-mono resize-none"
          />
          <p className="text-xs text-gray-400 mt-1">
            Perfil HA → Long-Lived Access Tokens → Crear token
          </p>
        </div>

        {/* Test button + result */}
        <div className="flex items-center gap-3">
          <button
            onClick={testConnection}
            disabled={testing || !config.url || !config.token}
            className="flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white rounded-lg text-sm font-medium hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            {testing ? (
              <Loader2 size={16} className="animate-spin" />
            ) : (
              <Home size={16} />
            )}
            Probar conexión
          </button>

          {testResult && (
            <div className={`flex items-center gap-2 text-sm font-medium ${
              testResult.ok ? 'text-green-600' : 'text-red-600'
            }`}>
              {testResult.ok
                ? <CheckCircle size={16} />
                : <XCircle size={16} />
              }
              {testResult.message}
            </div>
          )}
        </div>
      </div>

      {/* Server-side HA network mode */}
      <div className="bg-white rounded-xl border border-gray-200 p-6 shadow-sm">
        <div className="flex items-center gap-3 mb-4">
          <span className="text-xl">🌐</span>
          <div>
            <h2 className="text-lg font-semibold text-gray-800">Red del servidor → HA</h2>
            <p className="text-sm text-gray-500">
              Controla qué URL usa el <strong>servidor</strong> para disparar scripts de HA al canjear premios
            </p>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2">
          {(['external', 'internal', 'auto'] as const).map(mode => {
            const labels = { external: '🌍 External', internal: '🏠 Internal', auto: '🔄 Auto' };
            const descs = {
              external: 'HA_URL_EXTERNAL (Nabu Casa / IP pública)',
              internal: 'HA_URL_INTERNAL (homeassistant.local)',
              auto: 'Intenta external primero, luego internal',
            };
            const active = haNetworkMode === mode;
            return (
              <button
                key={mode}
                onClick={() => changeHaNetworkMode(mode)}
                disabled={haModeLoading || haNetworkMode === null}
                className={`p-3 rounded-lg border-2 text-left transition-all disabled:opacity-50 ${
                  active
                    ? 'border-indigo-500 bg-indigo-50'
                    : 'border-gray-200 bg-gray-50 hover:border-indigo-300'
                }`}
              >
                <p className={`font-semibold text-sm ${active ? 'text-indigo-700' : 'text-gray-700'}`}>
                  {labels[mode]}
                </p>
                <p className="text-xs text-gray-400 mt-0.5 leading-tight">{descs[mode]}</p>
              </button>
            );
          })}
        </div>

        <p className="text-xs text-gray-400 mt-3">
          Configura las URLs en <code className="bg-gray-100 px-1 rounded">backend/.env</code>:
          {' '}<code className="bg-gray-100 px-1 rounded">HA_URL_EXTERNAL</code> y{' '}
          <code className="bg-gray-100 px-1 rounded">HA_URL_INTERNAL</code>
        </p>
      </div>

      {/* WhatsApp Scheduler Toggle */}
      <div className="bg-white rounded-xl border border-gray-200 p-6 shadow-sm">
        <div className="flex items-center gap-3 mb-4">
          <span className="text-2xl">💬</span>
          <div>
            <h2 className="text-lg font-semibold text-gray-800">Recordatorios WhatsApp</h2>
            <p className="text-sm text-gray-500">Crons del supermercado (DRAFT 8:45 AM + cada 5 min)</p>
          </div>
        </div>

        <div className="flex items-center justify-between p-4 bg-gray-50 rounded-lg">
          <div>
            <p className="font-medium text-gray-800">
              {waEnabled === null ? 'Cargando...' : waEnabled ? '🟢 Activo' : '🔕 Desactivado'}
            </p>
            <p className="text-xs text-gray-500 mt-0.5">
              {waEnabled
                ? 'Los crons están enviando mensajes a WhatsApp'
                : 'Sin mensajes hasta que lo actives'}
            </p>
          </div>
          <button
            onClick={toggleWhatsapp}
            disabled={waLoading || waEnabled === null}
            className={`relative inline-flex h-7 w-12 items-center rounded-full transition-colors disabled:opacity-50 ${
              waEnabled ? 'bg-green-500' : 'bg-gray-300'
            }`}
          >
            {waLoading ? (
              <Loader2 size={14} className="animate-spin mx-auto text-white" />
            ) : (
              <span
                className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                  waEnabled ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            )}
          </button>
        </div>

        {waError && (
          <p className="mt-2 text-sm text-red-600 flex items-center gap-1">
            <XCircle size={14} /> {waError}
          </p>
        )}
      </div>

      {/* Info box */}
      <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 text-sm text-blue-800 space-y-2">
        <p className="font-semibold">¿Cómo configurar un premio con acción HA?</p>
        <p>Los premios con campo <code className="bg-blue-100 px-1 rounded">homeAssistantAction</code> en la base de datos se ejecutan automáticamente al canjearse.</p>
        <p className="font-medium mt-2">Ejemplo para "30 min TV Bonus":</p>
        <pre className="bg-white rounded p-2 text-xs overflow-x-auto border border-blue-200">{`{"type":"increment_sensor","entity_id":"sensor.tv_current_balance","value":30}`}</pre>
        <p className="font-medium mt-2">Ejemplo para "YouTube + 30 min TV":</p>
        <pre className="bg-white rounded p-2 text-xs overflow-x-auto border border-blue-200">{`{"type":"composite","entity_id":"","actions":[{"type":"increment_sensor","entity_id":"sensor.tv_current_balance","value":30},{"type":"call_service","entity_id":"switch.youtube_lock","service":"switch.turn_off"}]}`}</pre>
        <p className="text-xs text-blue-600 mt-2">
          Edita el campo <code>ha_action</code> directamente en MySQL o pide al admin que lo configure.
        </p>
      </div>
    </div>
  );
}

// ─── Activity History Panel ───────────────────────────────────────────────────

interface HistoryItem {
  id: number;
  type: 'task' | 'reward' | string;
  action: string;
  task_name: string | null;
  reward_name: string | null;
  coins_change: number;
  difficulty_feedback: string | null;
  timestamp: string;
}

interface HistoryResponse {
  items: HistoryItem[];
  total: number;
  balance: number;
  limit: number;
  offset: number;
}

function ActivityHistoryPanel() {
  const [filter, setFilter] = useState<'all' | 'reward' | 'task'>('all');
  const [page, setPage] = useState(0);
  const [data, setData] = useState<HistoryResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const limit = 50;

  useEffect(() => {
    setLoading(true);
    setError(null);
    const params = new URLSearchParams({
      mode: 'history',
      limit: String(limit),
      offset: String(page * limit),
    });
    if (filter !== 'all') params.set('type', filter);

    ApiClient.get<HistoryResponse>(`/api/timeline?${params}`)
      .then(d => setData(d))
      .catch(() => setError('No se pudo cargar el historial'))
      .finally(() => setLoading(false));
  }, [filter, page]);

  const formatDate = (ts: string) => {
    const d = new Date(ts);
    return d.toLocaleDateString('es-DO', { day: '2-digit', month: 'short', year: 'numeric' }) +
      ' ' + d.toLocaleTimeString('es-DO', { hour: '2-digit', minute: '2-digit', hour12: false });
  };

  const totalPages = data ? Math.ceil(data.total / limit) : 0;

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-semibold text-gray-800">📜 Historial de Actividad</h2>
        {data && (
          <div className="flex gap-4 text-sm">
            <span className="text-gray-500">{data.total} registros</span>
            <span className={`font-semibold ${data.balance >= 0 ? 'text-green-600' : 'text-red-600'}`}>
              Balance: {data.balance >= 0 ? '+' : ''}{data.balance} 🪙
            </span>
          </div>
        )}
      </div>

      {/* Filters */}
      <div className="flex gap-2">
        {(['all', 'reward', 'task'] as const).map(f => (
          <button
            key={f}
            onClick={() => { setFilter(f); setPage(0); }}
            className={`px-3 py-1.5 rounded-full text-sm font-medium transition-colors ${
              filter === f
                ? 'bg-indigo-600 text-white'
                : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
            }`}
          >
            {f === 'all' ? '🔍 Todo' : f === 'reward' ? '🎁 Redeems' : '✅ Tareas'}
          </button>
        ))}
      </div>

      {/* Table */}
      {loading && (
        <div className="flex justify-center py-12 text-gray-400">Cargando...</div>
      )}
      {error && (
        <div className="text-red-500 text-sm py-4">{error}</div>
      )}
      {!loading && data && (
        <>
          <div className="overflow-x-auto rounded-lg border border-gray-200">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 text-gray-500 uppercase text-xs">
                <tr>
                  <th className="px-4 py-3 text-left">Fecha</th>
                  <th className="px-4 py-3 text-left">Tipo</th>
                  <th className="px-4 py-3 text-left">Nombre</th>
                  <th className="px-4 py-3 text-right">Monedas</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {data.items.map(item => {
                  const isReward = item.type === 'reward';
                  const name = item.reward_name || item.task_name || '—';
                  const coins = item.coins_change;
                  return (
                    <tr key={item.id} className="hover:bg-gray-50">
                      <td className="px-4 py-3 text-gray-500 whitespace-nowrap">{formatDate(item.timestamp)}</td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${
                          isReward
                            ? 'bg-amber-100 text-amber-700'
                            : item.action === 'uncomplete'
                              ? 'bg-red-100 text-red-600'
                              : 'bg-green-100 text-green-700'
                        }`}>
                          {isReward ? '🎁 Redeem' : item.action === 'uncomplete' ? '↩️ Des-tarea' : '✅ Tarea'}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-gray-800">{name}</td>
                      <td className={`px-4 py-3 text-right font-semibold tabular-nums ${
                        coins > 0 ? 'text-green-600' : coins < 0 ? 'text-red-500' : 'text-gray-400'
                      }`}>
                        {coins > 0 ? '+' : ''}{coins}
                      </td>
                    </tr>
                  );
                })}
                {data.items.length === 0 && (
                  <tr>
                    <td colSpan={4} className="px-4 py-8 text-center text-gray-400">Sin registros</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex items-center justify-between text-sm text-gray-600">
              <button
                onClick={() => setPage(p => Math.max(0, p - 1))}
                disabled={page === 0}
                className="px-3 py-1.5 rounded border border-gray-200 disabled:opacity-40 hover:bg-gray-50"
              >
                ← Anterior
              </button>
              <span>Página {page + 1} de {totalPages}</span>
              <button
                onClick={() => setPage(p => Math.min(totalPages - 1, p + 1))}
                disabled={page >= totalPages - 1}
                className="px-3 py-1.5 rounded border border-gray-200 disabled:opacity-40 hover:bg-gray-50"
              >
                Siguiente →
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

export default AdminPanel;
