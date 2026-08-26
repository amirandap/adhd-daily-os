import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    // `tests/` vive fuera de `src/` para no entrar en el `tsc -b` del build
    // ni en el bundle de Vite. `backend/` corre su propia suite.
    include: ['tests/**/*.test.ts'],
    exclude: ['backend/**', 'node_modules/**', 'dist/**'],
    setupFiles: ['./tests/setup.ts'],
    restoreMocks: true,
    clearMocks: true,
  },
});
