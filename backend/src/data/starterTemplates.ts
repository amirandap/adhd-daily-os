/**
 * Plantillas de arranque del onboarding (POST /api/family/children).
 *
 * Datos genéricos y neutros: sin nombres propios ni datos personales. Todo se
 * inserta de forma idempotente y siempre ligado al niño/organización que crea
 * el padre; nada aquí es específico de una familia.
 */

export type StarterCategoryType = 'skill' | 'task_type' | 'reward_type' | 'time_slot';

export interface StarterCategory {
  /** Clave interna para que las tareas/premios referencien la categoría. */
  key: string;
  /** Id propuesto si la categoría no existe todavía (categories es global, sin organización). */
  id: string;
  name: string;
  emoji: string;
  type: StarterCategoryType;
  applicableTo: 'tasks' | 'rewards' | 'both';
  orderIndex: number;
}

export interface StarterTask {
  slug: string;
  name: string;
  description?: string;
  emoji: string;
  coins: number;
  skill: string;
  slot: string;
  /** HH:MM:SS; ambos o ninguno (CHECK chk_time_window). */
  window?: [string, string];
}

export interface StarterReward {
  slug: string;
  name: string;
  emoji: string;
  cost: number;
  type: string;
  dailyRedeemLimit?: number;
}

export interface StarterTemplate {
  id: StarterTemplateId;
  name: string;
  description: string;
  tasks: StarterTask[];
  rewards: StarterReward[];
}

export const STARTER_TEMPLATE_IDS = ['vacia', 'rutina-manana'] as const;
export type StarterTemplateId = (typeof STARTER_TEMPLATE_IDS)[number];

/** Categorías base: se aseguran siempre (también con la plantilla vacía) para poder crear tareas desde el admin. */
export const STARTER_CATEGORIES: StarterCategory[] = [
  { key: 'slot-morning', id: 'slot-morning', name: 'Mañana', emoji: '🌅', type: 'time_slot', applicableTo: 'both', orderIndex: 1 },
  { key: 'slot-afternoon', id: 'slot-afternoon', name: 'Tarde', emoji: '☀️', type: 'time_slot', applicableTo: 'both', orderIndex: 2 },
  { key: 'slot-evening', id: 'slot-evening', name: 'Noche', emoji: '🌙', type: 'time_slot', applicableTo: 'both', orderIndex: 3 },
  { key: 'skill-self', id: 'skill-self', name: 'Autocuidado', emoji: '🪥', type: 'skill', applicableTo: 'tasks', orderIndex: 1 },
  { key: 'skill-home', id: 'skill-home', name: 'Casa', emoji: '🏠', type: 'skill', applicableTo: 'tasks', orderIndex: 2 },
  { key: 'skill-school', id: 'skill-school', name: 'Escuela', emoji: '📚', type: 'skill', applicableTo: 'tasks', orderIndex: 3 },
  { key: 'type-routine', id: 'type-routine', name: 'Rutina', emoji: '🔁', type: 'task_type', applicableTo: 'tasks', orderIndex: 1 },
  { key: 'rtype-screen', id: 'rtype-screen', name: 'Pantallas', emoji: '📺', type: 'reward_type', applicableTo: 'rewards', orderIndex: 1 },
  { key: 'rtype-treat', id: 'rtype-treat', name: 'Premios', emoji: '🍦', type: 'reward_type', applicableTo: 'rewards', orderIndex: 2 },
  { key: 'rtype-play', id: 'rtype-play', name: 'Juego', emoji: '🎲', type: 'reward_type', applicableTo: 'rewards', orderIndex: 3 },
];

export const STARTER_TASK_TYPE_KEY = 'type-routine';

/** Etapas del flujo de supermercado que la funcionalidad necesita por organización. */
export const SUPERMERCADO_STAGES: ReadonlyArray<{ name: string; displayName: string }> = [
  { name: 'DRAFT', displayName: 'Borrador' },
  { name: 'PENDING_ORDER', displayName: 'Pendiente de pedido' },
  { name: 'RECEIVING', displayName: 'Recibiendo' },
  { name: 'CLOSED', displayName: 'Cerrado' },
];

export const STARTER_TEMPLATES: Record<StarterTemplateId, StarterTemplate> = {
  vacia: {
    id: 'vacia',
    name: 'Empezar vacía',
    description: 'Sin tareas ni premios: los creas tú desde el panel de administración.',
    tasks: [],
    rewards: [],
  },
  'rutina-manana': {
    id: 'rutina-manana',
    name: 'Rutina de la mañana',
    description: 'Cinco tareas sencillas para arrancar el día y tres premios para canjear.',
    tasks: [
      { slug: 'despertar', name: 'Levantarse y tender la cama', emoji: '🛏️', coins: 5, skill: 'skill-home', slot: 'slot-morning', window: ['06:30:00', '08:00:00'] },
      { slug: 'dientes', name: 'Cepillarse los dientes', description: 'Dos minutos, arriba y abajo', emoji: '🪥', coins: 5, skill: 'skill-self', slot: 'slot-morning', window: ['06:30:00', '08:00:00'] },
      { slug: 'vestirse', name: 'Vestirse', emoji: '👕', coins: 5, skill: 'skill-self', slot: 'slot-morning', window: ['06:30:00', '08:00:00'] },
      { slug: 'desayuno', name: 'Desayunar', emoji: '🥣', coins: 5, skill: 'skill-self', slot: 'slot-morning', window: ['06:30:00', '08:30:00'] },
      { slug: 'mochila', name: 'Preparar la mochila', emoji: '🎒', coins: 5, skill: 'skill-school', slot: 'slot-morning', window: ['06:30:00', '08:30:00'] },
    ],
    rewards: [
      { slug: 'tv-30', name: '30 minutos de TV', emoji: '📺', cost: 15, type: 'rtype-screen', dailyRedeemLimit: 2 },
      { slug: 'helado', name: 'Un postre especial', emoji: '🍦', cost: 30, type: 'rtype-treat' },
      { slug: 'juego-mesa', name: 'Juego de mesa en familia', emoji: '🎲', cost: 25, type: 'rtype-play' },
    ],
  },
};

export function isStarterTemplateId(value: string): value is StarterTemplateId {
  return (STARTER_TEMPLATE_IDS as readonly string[]).includes(value);
}
