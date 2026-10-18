import { useNavigate, useParams } from 'react-router-dom';
import { useEffect } from 'react';
import AdminPanel from './AdminPanel';
import { ADMIN_TAB_SLUGS, DEFAULT_ADMIN_TAB, tabFromSlug, type AdminTab } from './admin/adminTabs';

/**
 * AdminView — routed wrapper for the AdminPanel CRUD UI.
 *
 * Accessible at /admin (tareas por defecto) y /admin/<horario|tareas|recompensas|
 * categorias|configuracion|historial|constancia|castigos|accesos>.
 */
export function AdminView() {
  const navigate = useNavigate();
  const { tab: slug } = useParams<{ tab?: string }>();
  const tab = tabFromSlug(slug);

  // Slug desconocido → volver a /admin
  useEffect(() => {
    if (slug && !tab) navigate('/admin', { replace: true });
  }, [slug, tab, navigate]);

  const handleTabChange = (next: AdminTab) => navigate(`/admin/${ADMIN_TAB_SLUGS[next]}`);

  return (
    <div data-section="admin-view" className="h-screen flex flex-col">
      <AdminPanel
        tab={tab ?? DEFAULT_ADMIN_TAB}
        onTabChange={handleTabChange}
        onClose={() => navigate('/')}
      />
    </div>
  );
}

export default AdminView;
