// Rutas de la app y de /api/family que no pueden usarse como slug de familia.
export const RESERVED_SLUGS = new Set([
  'login', 'signup', 'bienvenida', 'admin', 'papa', 'timeline', 'calendario',
  'tienda', 'supermercado', 'asistente', 'health', 'api',
  'children', 'onboarding-status', 'onboarding-templates',
]);
