import React, { useState, useEffect } from 'react';
import { Plus, Edit2, Trash2, Save, X, ChevronDown, ChevronRight, Search } from 'lucide-react';
import CreateTaskModal from './CreateTaskModal';
import CreateRewardModal from './CreateRewardModal';
import CreateCategoryModal from './CreateCategoryModal';

// Tipos locales basados en la API
interface Task {
  id: string;
  name: string;
  description: string;
  skill: string;
  coins: number;
  completed: boolean;
  emoji: string;
  startTime?: string;
  endTime?: string;
  bonusTime?: number;
  // Campos normalizados (nuevos)
  taskTypeId?: string; // 'rutinas' | 'incentivos'
  skillId?: string;
  // Campo legacy (mantener para compatibilidad)
  categoryId?: string;
}

interface Reward {
  id: string;
  name: string;
  type: string;
  cost: number;
  emoji: string;
  categoryId?: string;
  category?: string;
}

interface RewardCategory {
  id: string;
  name: string;
  emoji: string;
  orderIndex?: number;
  startHour?: string | null;
  endHour?: string | null;
}

interface TaskCategory {
  id: string;
  name: string;
  emoji: string;
  description?: string;
  orderIndex?: number;
}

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
  const [activeTab, setActiveTab] = useState<'tasks' | 'rewards' | 'categories'>('tasks');
  const [tasks, setTasks] = useState<Task[]>([]);
  const [rewards, setRewards] = useState<Reward[]>([]);
  const [categories, setCategories] = useState<RewardCategory[]>([]);
  const [taskCategories, setTaskCategories] = useState<TaskCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [expandedCategories, setExpandedCategories] = useState<Set<string>>(new Set());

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

  // Cargar datos iniciales
  useEffect(() => {
    loadAllData();
  }, []);

  const loadAllData = async () => {
    setLoading(true);
    try {
      const [tasksRes, rewardsRes, categoriesRes, taskCategoriesRes] = await Promise.all([
        fetch('/api/tasks'),
        fetch('/api/rewards'),
        fetch('/api/reward-categories'),
        fetch('/api/task-categories')
      ]);

      if (tasksRes.ok) setTasks(await tasksRes.json());
      if (rewardsRes.ok) setRewards(await rewardsRes.json());
      if (categoriesRes.ok) setCategories(await categoriesRes.json());
      if (taskCategoriesRes.ok) setTaskCategories(await taskCategoriesRes.json());
    } catch (error) {
      console.error('Error loading data:', error);
    } finally {
      setLoading(false);
    }
  };

  // TAREAS - Handlers
  const startEditTask = (task: Task) => {
    setEditingId(task.id);
    setEditForm({
      name: task.name,
      description: task.description,
      skill: task.skill,
      coins: task.coins,
      emoji: task.emoji,
      startTime: task.startTime || '',
      endTime: task.endTime || '',
      bonusTime: task.bonusTime || 0,
      categoryId: task.categoryId || 'rutinas'
    });
  };

  const saveTask = async (taskId: string) => {
    try {
      const response = await fetch(`/api/tasks/${taskId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(editForm)
      });

      if (response.ok) {
        await loadAllData();
        setEditingId(null);
        setEditForm({});
      }
    } catch (error) {
      console.error('Error saving task:', error);
    }
  };

  const deleteTask = async (taskId: string) => {
    if (!confirm('¿Eliminar esta tarea permanentemente?')) return;

    try {
      const response = await fetch(`/api/tasks/${taskId}`, {
        method: 'DELETE'
      });

      if (response.ok) {
        await loadAllData();
      }
    } catch (error) {
      console.error('Error deleting task:', error);
    }
  };

  // RECOMPENSAS - Handlers
  const startEditReward = (reward: Reward) => {
    setEditingId(reward.id);
    setEditForm({
      name: reward.name,
      type: reward.type,
      cost: reward.cost,
      emoji: reward.emoji,
      categoryId: reward.categoryId || reward.category || 'premios'
    });
  };

  const saveReward = async (rewardId: string) => {
    try {
      const response = await fetch(`/api/rewards/${rewardId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(editForm)
      });

      if (response.ok) {
        await loadAllData();
        setEditingId(null);
        setEditForm({});
      }
    } catch (error) {
      console.error('Error saving reward:', error);
    }
  };

  const deleteReward = async (rewardId: string) => {
    if (!confirm('¿Eliminar esta recompensa permanentemente?')) return;

    try {
      const response = await fetch(`/api/rewards/${rewardId}`, {
        method: 'DELETE'
      });

      if (response.ok) {
        await loadAllData();
      }
    } catch (error) {
      console.error('Error deleting reward:', error);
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
    return rewards.filter(r => r.categoryId === categoryId || r.category === categoryId);
  };

  // Filtrar tareas por tipo (rutinas/incentivos)
  const typeFilteredTasks = taskTypeFilter === 'all'
    ? tasks
    : tasks.filter(t => (t.taskTypeId || t.categoryId || 'rutinas') === taskTypeFilter);

  // Filtrar tareas por skill
  const filteredTasks = taskSkillFilter === 'all' 
    ? typeFilteredTasks 
    : typeFilteredTasks.filter(t => t.skill === taskSkillFilter);

  // Filtrar recompensas por categoría
  const filteredRewards = rewardCategoryFilter === 'all'
    ? rewards
    : rewards.filter(r => r.categoryId === rewardCategoryFilter || r.category === rewardCategoryFilter);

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
        r.type.toLowerCase().includes(rewardSearchText.toLowerCase())
      )
    : filteredRewards;

  // Obtener skills únicos
  const uniqueSkills = Array.from(new Set(tasks.map(t => t.skill)));

  // Handlers para crear nuevos items
  const handleCreateTask = async (task: NewTask) => {
    const response = await fetch('/api/tasks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(task)
    });

    if (!response.ok) {
      throw new Error('Error al crear la tarea');
    }

    await loadAllData();
  };

  const handleCreateReward = async (reward: NewReward) => {
    const response = await fetch('/api/rewards', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(reward)
    });

    if (!response.ok) {
      throw new Error('Error al crear la recompensa');
    }

    await loadAllData();
  };

  const handleCreateCategory = async (category: NewCategory) => {
    const response = await fetch('/api/reward-categories', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(category)
    });

    if (!response.ok) {
      throw new Error('Error al crear la categoría');
    }

    await loadAllData();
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
                  🌅 Rutinas Diarias ({tasks.filter(t => (t.categoryId || 'rutinas') === 'rutinas').length})
                </button>
                <button
                  onClick={() => setTaskTypeFilter('incentivos')}
                  className={`px-4 py-2 rounded-full text-sm font-semibold transition-all shadow-sm ${
                    taskTypeFilter === 'incentivos'
                      ? 'bg-gradient-to-r from-amber-500 to-orange-500 text-white ring-2 ring-amber-300'
                      : 'bg-white text-gray-700 border-2 border-gray-200 hover:border-amber-300 hover:shadow-md'
                  }`}
                >
                  🎯 Tareas Incentivo ({tasks.filter(t => t.categoryId === 'incentivos').length})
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
                  const count = typeFilteredTasks.filter(t => t.skill === skill).length;
                  const colorClass = getSkillColor(skill).split(' ')[0]; // Extraer solo el bg-color
                  return (
                    <button
                      key={skill}
                      onClick={() => setTaskSkillFilter(skill)}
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
                            <span className={`px-3 py-1 rounded-full text-xs font-medium ${getSkillColor(task.skill)}`}>
                              {task.skill}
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
                          value={editForm.categoryId || editForm.type || 'premios'}
                          onChange={(e) => setEditForm({ 
                            ...editForm, 
                            categoryId: e.target.value,
                            type: e.target.value 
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
                          <p className="text-sm text-gray-600 mb-2">{reward.type}</p>
                          <div className="flex gap-2 flex-wrap">
                            <span className="px-3 py-1 bg-purple-100 text-purple-800 rounded-full text-xs font-medium">
                              {reward.cost} 🪙
                            </span>
                            {reward.categoryId && (
                              <span className="px-3 py-1 bg-gray-100 text-gray-700 rounded-full text-xs font-medium">
                                {reward.categoryId}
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
                                  <div className="text-sm text-gray-600">{reward.type}</div>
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

export default AdminPanel;
