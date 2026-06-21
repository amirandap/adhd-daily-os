import { useNavigate, useParams } from 'react-router-dom';
import { useEffect } from 'react';
import AdminPanel from './AdminPanel';

/**
 * AdminView — routed wrapper for the AdminPanel CRUD UI.
 *
 * Accessible at:
 *   /admin         → default (tasks tab)
 *   /admin/tasks   → tasks tab
 *   /admin/rewards → rewards tab
 *   /admin/categories → categories tab
 */
export function AdminView() {
  const navigate = useNavigate();
  const { tab } = useParams<{ tab?: string }>();

  // Validate tab parameter (only used for future deep-linking)
  useEffect(() => {
    const validTabs = ['tasks', 'rewards', 'categories', 'castigos', 'history'];
    if (tab && !validTabs.includes(tab)) {
      navigate('/admin', { replace: true });
    }
  }, [tab, navigate]);

  return (
    <div data-section="admin-view" className="h-screen flex flex-col">
      <AdminPanel
        onClose={() => navigate('/')}
      />
    </div>
  );
}

export default AdminView;
