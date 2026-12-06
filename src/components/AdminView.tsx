import { useNavigate, useParams } from 'react-router-dom';
import { useEffect } from 'react';
import AdminPanel from './AdminPanel';
import { OnboardingBanner } from './onboarding/OnboardingBanner';
import {
  ADMIN_TAB_SLUGS, DEFAULT_ADMIN_TAB, DEFAULT_TASKS_VIEW, TASKS_VIEW_SLUGS,
  tabFromSlug, tasksViewFromSlug, type AdminTab, type TasksView,
} from './admin/adminTabs';

/**
 * AdminView — routed wrapper for the AdminPanel CRUD UI.
 *
 * Accessible at /admin (tareas por defecto) y /admin/<horario|tareas|recompensas|
 * categorias|configuracion|historial|constancia|castigos|accesos>, y
 * /admin/tareas/<lista|agenda> para la vista de tareas.
 */
export function AdminView() {
  const navigate = useNavigate();
  const { tab: slug, view, sub } = useParams<{ tab?: string; view?: string; sub?: string }>();
  const viewSlug = [view, sub].filter(Boolean).join('/');
  const tab = tabFromSlug(slug);
  const tasksView = tasksViewFromSlug(viewSlug);

  // Slug desconocido → volver a /admin; vista solo existe en Tareas
  useEffect(() => {
    if (slug && !tab) navigate('/admin', { replace: true });
    else if (viewSlug && (tab !== 'tasks' || !tasksView)) {
      navigate(`/admin/${slug}`, { replace: true });
    }
  }, [slug, viewSlug, tab, tasksView, navigate]);

  const handleTabChange = (next: AdminTab) => navigate(`/admin/${ADMIN_TAB_SLUGS[next]}`);
  const handleTasksViewChange = (next: TasksView) =>
    navigate(`/admin/${ADMIN_TAB_SLUGS.tasks}/${TASKS_VIEW_SLUGS[next]}`);

  return (
    <div data-section="admin-view" className="h-dvh flex flex-col">
      <OnboardingBanner />
      <AdminPanel
        tab={tab ?? DEFAULT_ADMIN_TAB}
        onTabChange={handleTabChange}
        tasksView={tasksView ?? DEFAULT_TASKS_VIEW}
        onTasksViewChange={handleTasksViewChange}
        onClose={() => navigate('/')}
      />
    </div>
  );
}

export default AdminView;
