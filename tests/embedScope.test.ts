/**
 * Alcance del embed en el frontend: solo `interactive` habilita acciones (falla cerrado) y,
 * dentro de una sesión embed, tienda e incentivos viven bajo /embed/ (no sacan al iframe).
 */
import { describe, it, expect } from 'vitest';
import { isEmbedReadOnly, parseEmbedScope, timelineRoutes } from '../src/services/embedScope';

describe('parseEmbedScope', () => {
  it('solo "interactive" es interactivo; cualquier otro valor cae en "read"', () => {
    expect(parseEmbedScope('interactive')).toBe('interactive');
    expect(parseEmbedScope('read')).toBe('read');
    expect(parseEmbedScope('timeline:read')).toBe('read');
    expect(parseEmbedScope(undefined)).toBe('read');
    expect(parseEmbedScope(null)).toBe('read');
    expect(parseEmbedScope({ scope: 'interactive' })).toBe('read');
  });
});

describe('isEmbedReadOnly', () => {
  it('en embed con alcance read o desconocido, todo es de solo lectura', () => {
    expect(isEmbedReadOnly(true, 'read')).toBe(true);
    expect(isEmbedReadOnly(true, null)).toBe(true);
  });

  it('en embed con alcance interactive se habilitan círculos, tienda e incentivos', () => {
    expect(isEmbedReadOnly(true, 'interactive')).toBe(false);
  });

  it('fuera de embed (la app normal) nunca es de solo lectura', () => {
    expect(isEmbedReadOnly(false, null)).toBe(false);
    expect(isEmbedReadOnly(false, 'read')).toBe(false);
  });
});

describe('timelineRoutes', () => {
  it('en embed todo queda bajo /embed/ (único prefijo enmarcable desde HA)', () => {
    const routes = timelineRoutes(true);
    expect(routes).toEqual({ timeline: '/embed/timeline', shop: '/embed/tienda', incentives: '/embed/incentivos' });
    for (const path of Object.values(routes)) expect(path.startsWith('/embed/')).toBe(true);
  });

  it('fuera de embed conserva las rutas de siempre', () => {
    expect(timelineRoutes(false)).toEqual({ timeline: '/timeline', shop: '/timeline/tienda', incentives: '/timeline/incentivos' });
  });
});
