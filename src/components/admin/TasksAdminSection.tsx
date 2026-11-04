import { useState } from 'react';
import { Plus, Search } from 'lucide-react';
import { Logger } from '../../utils/logger';
import { useConfirmDialog } from '../../hooks/useConfirmDialog';
import CreateTaskModal from '../CreateTaskModal';
import { useTasks, useTaskCategories } from '../../hooks/reactQuery';
import { useCreateTask, useUpdateTask, useUpdateTaskCategory, useDeleteTask } from '../../hooks/reactQuery';
import type { Task as APITask } from '../../models/interfaces';
import type { EditFormState } from './types';
import { TasksAgendaView } from './TasksAgendaView';
import { TasksSimpleView } from './TasksSimpleView';
import { TaskAdminCard } from './TaskAdminCard';
import { TaskEditForm } from './TaskEditForm';
import type { TasksView } from './adminTabs';

// Tipos locales basados en la API (extended from API Task)
// AdminPanel uses skillId and categoryId for legacy compatibility
type Task = APITask;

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

function getSkillColor(skill: string): string {
  const normalized = skill.toLowerCase();
  if (normalized.includes('rutina')) return 'bg-blue-50 border-blue-300 text-blue-900';
  if (normalized.includes('autonomía') || normalized.includes('autocuidado')) return 'bg-emerald-50 border-emerald-300 text-emerald-900';
  if (normalized.includes('autorregulación')) return 'bg-purple-50 border-purple-300 text-purple-900';
  if (normalized.includes('social') || normalized.includes('comunicación')) return 'bg-yellow-50 border-yellow-300 text-yellow-900';
  return 'bg-gray-50 border-gray-300 text-gray-900';
}

const VIEW_LABELS: Record<TasksView, string> = { list: 'Lista', agenda: 'Agenda', simple: 'Simple' };

interface TasksAdminSectionProps {
  /** Vista controlada desde la URL; sin ella la sección lleva su propio estado. */
  view?: TasksView;
  onViewChange?: (view: TasksView) => void;
}

export function TasksAdminSection({ view, onViewChange }: TasksAdminSectionProps = {}) {
  const { confirm, dialog: confirmDialog } = useConfirmDialog();
  const { data: tasks = [] } = useTasks();
  const { data: taskCategories = [] } = useTaskCategories();

  const createTaskMutation = useCreateTask();
  const updateTaskMutation = useUpdateTask();
  const patchTaskMutation = useUpdateTaskCategory(); // PATCH: la agenda solo manda las horas
  const deleteTaskMutation = useDeleteTask();

  const [editingId, setEditingId] = useState<string | null>(null);
  const [taskSkillFilter, setTaskSkillFilter] = useState<string>('all');
  const [taskTypeFilter, setTaskTypeFilter] = useState<string>('all'); // 'all', 'rutinas', 'incentivos'
  const [taskSearchText, setTaskSearchText] = useState('');
  const [showCreateTaskModal, setShowCreateTaskModal] = useState(false);
  const [localView, setLocalView] = useState<TasksView>('list');
  const viewMode = view ?? localView;
  const setViewMode = (next: TasksView) => (onViewChange ? onViewChange(next) : setLocalView(next));
  const [editForm, setEditForm] = useState<EditFormState>({});

  // TAREAS - Handlers
  const startEditTask = (task: Task) => {
    setEditingId(task.id);
    setEditForm({
      name: task.name,
      description: task.description,
      // Hay tareas sin habilidad (null): el servidor no acepta null, así que se omite
      skill: task.skillId ?? undefined,
      coins: task.coins,
      emoji: task.emoji,
      // La API devuelve HH:MM:SS pero la validación del guardado exige HH:MM.
      startTime: task.startTime?.slice(0, 5) || '',
      endTime: task.endTime?.slice(0, 5) || '',
      bonusTime: task.bonusTime || 0,
      categoryId: task.taskTypeId || 'rutinas',
      incentiveSlotId: task.timeSlotId ?? null
    });
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditForm({});
  };

  const saveTask = async (taskId: string) => {
    try {
      const { incentiveSlotId, ...fields } = editForm;
      await updateTaskMutation.mutateAsync({
        taskId,
        // La categoría de incentivo solo aplica a tareas de incentivo; las demás la dejan vacía.
        updates: { ...fields, timeSlotId: editForm.categoryId === 'incentivos' ? incentiveSlotId ?? null : null },
      });
      setEditingId(null);
      setEditForm({});
    } catch (error) {
      Logger.error('Error saving task:', error);
    }
  };

  const changeTaskTime = async (taskId: string, startTime: string, endTime: string) => {
    await patchTaskMutation.mutateAsync({ taskId, updates: { startTime, endTime } });
  };

  const changeTaskDays = async (taskId: string, days: number[]) => {
    await patchTaskMutation.mutateAsync({ taskId, updates: { daysOfWeek: [...days].sort((a, b) => a - b).join(',') } });
  };

  const deleteTask = async (taskId: string) => {
    const name = tasks.find(t => String(t.id) === String(taskId))?.name;
    const ok = await confirm({
      title: name ? `¿Eliminar "${name}"?` : '¿Eliminar esta tarea?',
      message: 'Se elimina de las rutinas de forma permanente. No se puede deshacer.',
      confirmLabel: 'Sí, eliminar tarea',
      destructive: true,
    });
    if (!ok) return;

    try {
      await deleteTaskMutation.mutateAsync(taskId);
    } catch (error) {
      Logger.error('Error deleting task:', error);
    }
  };

  const handleCreateTask = async (task: NewTask) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await createTaskMutation.mutateAsync(task as any);
  };

  // Filtrar tareas por tipo (rutinas/incentivos)
  const typeFilteredTasks = taskTypeFilter === 'all'
    ? tasks
    : tasks.filter(t => t.taskTypeId === taskTypeFilter);

  // Filtrar tareas por skill
  const filteredTasks = taskSkillFilter === 'all'
    ? typeFilteredTasks
    : typeFilteredTasks.filter(t => t.skillId === taskSkillFilter);

  // Aplicar búsqueda de texto a tareas
  const searchedTasks = taskSearchText.trim()
    ? filteredTasks.filter(t =>
        t.name.toLowerCase().includes(taskSearchText.toLowerCase()) ||
        t.description.toLowerCase().includes(taskSearchText.toLowerCase())
      )
    : filteredTasks;

  // Obtener skills únicos
  const uniqueSkills = Array.from(new Set(tasks.map(t => t.skillId)));

  const editingTask = editingId ? tasks.find(t => t.id === editingId) : undefined;
  if (editingTask) {
    return (
      <TaskEditForm
        task={editingTask}
        categories={taskCategories}
        form={editForm}
        isSaving={updateTaskMutation.isPending}
        onChange={setEditForm}
        onSave={() => saveTask(editingTask.id)}
        onCancel={cancelEdit}
      />
    );
  }

  return (
    <div className="space-y-4">
      {confirmDialog}
      <div className="flex justify-between items-center mb-4">
        <div className="inline-flex rounded-lg border border-gray-300 overflow-hidden" role="group" aria-label="Vista de tareas">
          {(['list', 'agenda', 'simple'] as const).map(mode => (
            <button
              key={mode}
              type="button"
              aria-pressed={viewMode === mode}
              onClick={() => setViewMode(mode)}
              className={`px-4 py-2 text-sm font-medium ${viewMode === mode ? 'bg-indigo-600 text-white' : 'bg-white text-gray-700 hover:bg-gray-50'}`}
            >
              {VIEW_LABELS[mode]}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => setShowCreateTaskModal(true)}
          className="bg-green-600 text-white px-4 py-2 rounded-lg hover:bg-green-700 transition-colors flex items-center gap-2"
        >
          <Plus size={20} aria-hidden="true" />
          Nueva Tarea
        </button>
      </div>

      {/* Barra de búsqueda */}
      <div className="relative">
        <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400" size={20} aria-hidden="true" />
        <input
          type="text"
          value={taskSearchText}
          onChange={(e) => setTaskSearchText(e.target.value)}
          placeholder="Buscar por nombre o descripción..."
          aria-label="Buscar tareas por nombre o descripción"
          className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
        />
      </div>

      {/* Pills de Filtro por Tipo de Tarea (Rutinas/Incentivos) */}
      <div className="flex gap-2 flex-wrap mb-3" role="group" aria-label="Filtrar por tipo de tarea">
        <button
          type="button"
          aria-pressed={taskTypeFilter === 'all'}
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
          type="button"
          aria-pressed={taskTypeFilter === 'rutinas'}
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
          type="button"
          aria-pressed={taskTypeFilter === 'incentivos'}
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
      <div className="flex gap-2 flex-wrap mb-4" role="group" aria-label="Filtrar por habilidad">
        <button
          type="button"
          aria-pressed={taskSkillFilter === 'all'}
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
              type="button"
              aria-pressed={taskSkillFilter === skill}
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

      {viewMode === 'agenda' && (
        <TasksAgendaView
          tasks={searchedTasks}
          onTimeChange={changeTaskTime}
          onDaysChange={changeTaskDays}
          onSelect={startEditTask}
        />
      )}

      {viewMode === 'simple' && (
        <TasksSimpleView
          tasks={searchedTasks}
          onTimeChange={changeTaskTime}
          onEdit={startEditTask}
        />
      )}

      {viewMode === 'list' && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {searchedTasks.map((task) => (
            <TaskAdminCard
              key={task.id}
              task={task}
              onEdit={() => startEditTask(task)}
              onDelete={() => deleteTask(task.id)}
            />
          ))}
        </div>
      )}

      {searchedTasks.length === 0 && tasks.length > 0 && (
        <div className="text-center py-12 bg-white rounded-lg border-2 border-dashed border-gray-300">
          <div className="text-4xl mb-2" aria-hidden="true">🔍</div>
          <p className="text-gray-600">
            {taskSearchText
              ? 'No se encontraron tareas con ese criterio de búsqueda'
              : 'No hay tareas en esta categoría'
            }
          </p>
          <button
            type="button"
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
          <div className="text-4xl mb-2" aria-hidden="true">📋</div>
          <p className="text-gray-600">No hay tareas configuradas</p>
          <button
            type="button"
            onClick={() => setShowCreateTaskModal(true)}
            className="mt-4 bg-green-600 text-white px-6 py-2 rounded-lg hover:bg-green-700 transition-colors"
          >
            Crear primera tarea
          </button>
        </div>
      )}

      <CreateTaskModal
        isOpen={showCreateTaskModal}
        onClose={() => setShowCreateTaskModal(false)}
        onSave={handleCreateTask}
        taskCategories={taskCategories}
      />
    </div>
  );
}

export default TasksAdminSection;
