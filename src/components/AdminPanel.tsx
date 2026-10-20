import React, { useEffect, useState } from 'react';
import { useTasks, useRewards, useRewardCategories, useTaskCategories } from '../hooks/reactQuery';
import { ProfileSwitcherButton } from './profile-switcher';
import { AccessTab } from './admin/AccessTab';
import { CastigosTab } from './admin/CastigosTab';
import { ConsistencyTab } from './admin/ConsistencyTab';
import { HAConfigPanel } from './admin/HAConfigPanel';
import { ActivityHistoryPanel } from './admin/ActivityHistoryPanel';
import { TasksAdminSection } from './admin/TasksAdminSection';
import { RewardsAdminSection } from './admin/RewardsAdminSection';
import { CategoriesAdminSection } from './admin/CategoriesAdminSection';
import { RoutineScheduleEditor } from './admin/RoutineScheduleEditor';
import { DEFAULT_ADMIN_TAB, type AdminTab, type TasksView } from './admin/adminTabs';

interface AdminPanelProps {
  onClose?: () => void;
  /** Tab controlada desde la URL (/admin/:tab). Sin ella, el panel lleva su propio estado. */
  tab?: AdminTab;
  onTabChange?: (tab: AdminTab) => void;
  /** Vista de la tab Tareas controlada desde la URL (/admin/tareas/:view). */
  tasksView?: TasksView;
  onTasksViewChange?: (view: TasksView) => void;
}

const AdminPanel: React.FC<AdminPanelProps> = ({ onClose, tab, onTabChange, tasksView, onTasksViewChange }) => {
  const [localTab, setLocalTab] = useState<AdminTab>(DEFAULT_ADMIN_TAB);
  const activeTab = tab ?? localTab;
  const setActiveTab = (next: AdminTab) => (onTabChange ? onTabChange(next) : setLocalTab(next));
  const [scheduleOpened, setScheduleOpened] = useState(activeTab === 'schedule');
  useEffect(() => {
    if (activeTab === 'schedule') setScheduleOpened(true);
  }, [activeTab]);

  // ─── React Query: single source of truth ────────────────────────────
  const { data: tasks = [], isLoading: loadingTasks } = useTasks();
  const { data: rewards = [], isLoading: loadingRewards } = useRewards();
  const { data: categories = [], isLoading: loadingCategories } = useRewardCategories();
  const { isLoading: loadingTaskCategories } = useTaskCategories();
  const loading = loadingTasks || loadingRewards || loadingCategories || loadingTaskCategories;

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
      {/* Tabs: son la cabecera del panel; perfil y Volver van a la derecha */}
      <div className="bg-white shadow-sm border-b border-gray-200 flex-shrink-0">
        <div className="max-w-7xl mx-auto px-6 flex items-center justify-between gap-4">
          <div className="flex gap-4 overflow-x-auto whitespace-nowrap min-w-0" role="tablist" aria-label="Panel de administración">
            <button
              onClick={() => setActiveTab('schedule')}
              className={`px-4 py-3 font-medium border-b-2 transition-colors ${
                activeTab === 'schedule'
                  ? 'border-indigo-600 text-indigo-600'
                  : 'border-transparent text-gray-600 hover:text-gray-800'
              }`}
            >
              🗓️ Horario
            </button>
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
              onClick={() => setActiveTab('consistency')}
              className={`px-4 py-3 font-medium border-b-2 transition-colors ${
                activeTab === 'consistency'
                  ? 'border-emerald-600 text-emerald-600'
                  : 'border-transparent text-gray-600 hover:text-gray-800'
              }`}
            >
              📈 Constancia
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
          <div className="flex items-center gap-3 flex-shrink-0">
            <ProfileSwitcherButton />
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
      </div>

      {/* Content Area */}
      <div className="flex-1 overflow-y-auto">
        <div className="max-w-7xl mx-auto px-6 py-6">
          {/* The three CRUD tabs stay mounted (visibility toggled with `hidden`)
              so their filter/search/edit/modal state survives a tab switch —
              unmounting them on switch would reset that state. Their queries
              are the same react-query keys the panel already fetches for the
              tab counts, so keeping them mounted adds no extra network. The
              other tabs below stay conditional (unmounted) — they either fetch
              on mount (Historial, Accesos) and shouldn't do so eagerly, or
              have no filter state worth persisting. */}
          {/* TAREAS TAB */}
          <div hidden={activeTab !== 'tasks'}><TasksAdminSection view={tasksView} onViewChange={onTasksViewChange} /></div>

          {/* RECOMPENSAS TAB */}
          <div hidden={activeTab !== 'rewards'}><RewardsAdminSection /></div>

          {/* CATEGORÍAS TAB */}
          <div hidden={activeTab !== 'categories'}><CategoriesAdminSection /></div>

          {/* Keep the schedule draft when moving between admin tabs. */}
          {scheduleOpened && <div hidden={activeTab !== 'schedule'}><RoutineScheduleEditor /></div>}

          {/* CONFIG TAB */}
          {activeTab === 'config' && <HAConfigPanel />}

          {/* HISTORIAL TAB */}
          {activeTab === 'history' && <ActivityHistoryPanel />}

          {/* CASTIGOS TAB */}
          {activeTab === 'consistency' && <ConsistencyTab />}

          {activeTab === 'castigos' && <CastigosTab />}

          {activeTab === 'access' && <AccessTab />}
        </div>
      </div>
    </div>
  );
};

export default AdminPanel;
