import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

describe('useTaskOverride', () => {
  const src = readFileSync('src/hooks/useTaskOverride.ts', 'utf8');
  it('no lleva ninguna contraseña embebida y verifica en el servidor', () => {
    expect(src).not.toMatch(/8080/);
    expect(src).not.toMatch(/expectedPassword/);
    expect(src).toContain('/api/child-auth/verify-parent');
  });
});
