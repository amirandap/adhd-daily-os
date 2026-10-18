export type AdminTab =
  | 'tasks' | 'rewards' | 'categories' | 'schedule' | 'config'
  | 'history' | 'castigos' | 'access' | 'consistency';

/** Slug de URL (/admin/<slug>) de cada tab del panel. */
export const ADMIN_TAB_SLUGS: Record<AdminTab, string> = {
  schedule: 'horario',
  tasks: 'tareas',
  rewards: 'recompensas',
  categories: 'categorias',
  config: 'configuracion',
  history: 'historial',
  consistency: 'constancia',
  castigos: 'castigos',
  access: 'accesos',
};

export const DEFAULT_ADMIN_TAB: AdminTab = 'tasks';

export function tabFromSlug(slug: string | undefined): AdminTab | null {
  const entry = Object.entries(ADMIN_TAB_SLUGS).find(([, s]) => s === slug);
  return entry ? (entry[0] as AdminTab) : null;
}
