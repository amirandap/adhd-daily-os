// Rutas de la app y de /api/family que no pueden usarse como slug de familia.
export const RESERVED_SLUGS = new Set([
  'login', 'signup', 'bienvenida', 'admin', 'papa', 'timeline', 'calendario',
  'tienda', 'supermercado', 'asistente', 'health', 'api',
  'children', 'onboarding-status', 'onboarding-templates',
  // Primer segmento de rutas de la app: `/:familia/:nino` no puede confundirse con ellas.
  'horario', 'embed', 'incidentes', 'incentivos',
]);
