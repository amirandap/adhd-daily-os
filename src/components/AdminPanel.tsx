import React, { useEffect, useState } from 'react';
import { useTasks, useRewards, useRewardCategories, useTaskCategories } from '../hooks/reactQuery';
import { ProfileSwitcherButton } from './profile-switcher';
import { AccessTab } from './admin/AccessTab';
import { SensoryTab } from './admin/SensoryTab';
import { CastigosTab } from './admin/CastigosTab';
import { ConsistencyTab } from './admin/ConsistencyTab';
import { SummaryTab } from './admin/SummaryTab';
import { TemplatesPanel } from './admin/TemplatesPanel';
import { HAConfigPanel } from './admin/HAConfigPanel';
import { ActivityHistoryPanel } from './admin/ActivityHistoryPanel';
import { TasksAdminSection } from './admin/TasksAdminSection';
import { RewardsAdminSection } from './admin/RewardsAdminSection';
import { CategoriesAdminSection } from './admin/CategoriesAdminSection';
import { RoutineScheduleEditor } from './admin/RoutineScheduleEditor';
import { Button, LoadingState } from './ui';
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

  const tabs: { id: AdminTab; label: string }[] = [
    { id: 'schedule', label: '🗓️ Horario' },
    { id: 'tasks', label: `🎯 Tareas (${tasks.length})` },
    { id: 'rewards', label: `🎁 Recompensas (${rewards.length})` },
    { id: 'categories', label: `🏷️ Categorías (${categories.length})` },
    { id: 'config', label: '⚙️ Configuración' },
    { id: 'history', label: '📜 Historial' },
    { id: 'summary', label: '📊 Resumen' },
    { id: 'consistency', label: '📈 Constancia' },
    { id: 'castigos', label: '⚡ Castigos' },
    { id: 'access', label: '🔐 Accesos' },
    { id: 'sensory', label: '🎧 Sensorial' },
  ];

  const handleTabKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const keys = ['ArrowLeft', 'ArrowRight', 'Home', 'End'];
    if (!keys.includes(event.key)) return;
    event.preventDefault();
    const index = tabs.findIndex((t) => t.id === activeTab);
    let nextIndex = index;
    if (event.key === 'ArrowRight') nextIndex = (index + 1) % tabs.length;
    if (event.key === 'ArrowLeft') nextIndex = (index - 1 + tabs.length) % tabs.length;
    if (event.key === 'Home') nextIndex = 0;
    if (event.key === 'End') nextIndex = tabs.length - 1;
    const next = tabs[nextIndex].id;
    setActiveTab(next);
    document.getElementById(`admin-tab-${next}`)?.focus();
  };

  if (loading) {
    return (
      <div className="h-dvh bg-slate-50 flex items-center justify-center">
        <LoadingState message="Cargando panel de administración..." />
      </div>
    );
  }

  return (
    <div className="h-dvh bg-slate-50 flex flex-col overflow-hidden">
      {/* Tabs: son la cabecera del panel; perfil y Volver van a la derecha */}
      <div className="bg-white shadow-sm border-b border-gray-200 flex-shrink-0">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 flex items-center justify-between gap-4">
          <div className="relative min-w-0 flex-1">
            <div
              className="flex gap-1 overflow-x-auto whitespace-nowrap [mask-image:linear-gradient(to_right,transparent,black_12px,black_calc(100%-24px),transparent)]"
              role="tablist"
              aria-label="Panel de administración"
              onKeyDown={handleTabKeyDown}
            >
              {tabs.map(({ id, label }) => {
                const selected = activeTab === id;
                return (
                  <button
                    key={id}
                    id={`admin-tab-${id}`}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    aria-controls={`admin-panel-${id}`}
                    tabIndex={selected ? 0 : -1}
                    onClick={() => setActiveTab(id)}
                    className={`shrink-0 min-h-11 px-4 py-3 font-medium border-b-2 transition-colors ${
                      selected
                        ? 'border-indigo-600 text-indigo-700'
                        : 'border-transparent text-gray-600 hover:text-gray-800'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="flex items-center gap-3 flex-shrink-0">
            <ProfileSwitcherButton />
            {onClose && (
              <Button onClick={onClose}>Volver</Button>
            )}
          </div>
        </div>
      </div>

      {/* Content Area */}
      <div className="flex-1 overflow-y-auto">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 py-4 sm:py-6">
          {/* The three CRUD tabs stay mounted (visibility toggled with `hidden`)
              so their filter/search/edit/modal state survives a tab switch —
              unmounting them on switch would reset that state. Their queries
              are the same react-query keys the panel already fetches for the
              tab counts, so keeping them mounted adds no extra network. The
              other tabs below stay conditional (unmounted) — they either fetch
              on mount (Historial, Accesos) and shouldn't do so eagerly, or
              have no filter state worth persisting. */}
          {/* TAREAS TAB */}
          <div role="tabpanel" id="admin-panel-tasks" aria-labelledby="admin-tab-tasks" hidden={activeTab !== 'tasks'}><TasksAdminSection view={tasksView} onViewChange={onTasksViewChange} /></div>

          {/* RECOMPENSAS TAB */}
          <div role="tabpanel" id="admin-panel-rewards" aria-labelledby="admin-tab-rewards" hidden={activeTab !== 'rewards'}><RewardsAdminSection /></div>

          {/* CATEGORÍAS TAB */}
          <div role="tabpanel" id="admin-panel-categories" aria-labelledby="admin-tab-categories" hidden={activeTab !== 'categories'}><CategoriesAdminSection /></div>

          {/* Keep the schedule draft when moving between admin tabs. */}
          {scheduleOpened && <div role="tabpanel" id="admin-panel-schedule" aria-labelledby="admin-tab-schedule" hidden={activeTab !== 'schedule'}><RoutineScheduleEditor /></div>}

          {/* CONFIG TAB */}
          {activeTab === 'config' && <div role="tabpanel" id="admin-panel-config" aria-labelledby="admin-tab-config"><div className="space-y-6"><HAConfigPanel /><TemplatesPanel /></div></div>}

          {/* HISTORIAL TAB */}
          {activeTab === 'history' && <div role="tabpanel" id="admin-panel-history" aria-labelledby="admin-tab-history"><ActivityHistoryPanel /></div>}

          {/* CASTIGOS TAB */}
          {activeTab === 'summary' && <div role="tabpanel" id="admin-panel-summary" aria-labelledby="admin-tab-summary"><SummaryTab /></div>}

          {activeTab === 'consistency' && <div role="tabpanel" id="admin-panel-consistency" aria-labelledby="admin-tab-consistency"><ConsistencyTab /></div>}

          {activeTab === 'castigos' && <div role="tabpanel" id="admin-panel-castigos" aria-labelledby="admin-tab-castigos"><CastigosTab /></div>}

          {activeTab === 'access' && <div role="tabpanel" id="admin-panel-access" aria-labelledby="admin-tab-access"><AccessTab /></div>}

          {activeTab === 'sensory' && <div role="tabpanel" id="admin-panel-sensory" aria-labelledby="admin-tab-sensory"><SensoryTab /></div>}
        </div>
      </div>
    </div>
  );
};

export default AdminPanel;
