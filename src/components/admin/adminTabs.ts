export type AdminTab =
  | 'tasks' | 'rewards' | 'categories' | 'schedule' | 'config'
  | 'history' | 'castigos' | 'access' | 'consistency' | 'sensory' | 'summary';

/** Slug de URL (/admin/<slug>) de cada tab del panel. */
export const ADMIN_TAB_SLUGS: Record<AdminTab, string> = {
  schedule: 'horario',
  tasks: 'tareas',
  rewards: 'recompensas',
  categories: 'categorias',
  config: 'configuracion',
  history: 'historial',
  consistency: 'constancia',
  summary: 'resumen',
  castigos: 'castigos',
  access: 'accesos',
  sensory: 'sensorial',
};

export const DEFAULT_ADMIN_TAB: AdminTab = 'tasks';

export function tabFromSlug(slug: string | undefined): AdminTab | null {
  const entry = Object.entries(ADMIN_TAB_SLUGS).find(([, s]) => s === slug);
  return entry ? (entry[0] as AdminTab) : null;
}

export type TasksView = 'list' | 'agenda' | 'simple';

/** Sub-ruta de la tab Tareas: /admin/tareas/lista, /admin/tareas/agenda y /admin/tareas/agenda/simple. */
export const TASKS_VIEW_SLUGS: Record<TasksView, string> = {
  list: 'lista',
  agenda: 'agenda',
  simple: 'agenda/simple',
};

export const DEFAULT_TASKS_VIEW: TasksView = 'list';

export function tasksViewFromSlug(slug: string | undefined): TasksView | null {
  const entry = Object.entries(TASKS_VIEW_SLUGS).find(([, s]) => s === slug);
  return entry ? (entry[0] as TasksView) : null;
}
