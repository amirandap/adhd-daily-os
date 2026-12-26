import { defineConfig } from 'vitest/config';

export default defineConfig({
  esbuild: { jsx: 'automatic' },
  test: {
    // Node por defecto; los tests de DOM optan con `// @vitest-environment jsdom`.
    environment: 'node',
    // `tests/` vive fuera de `src/` para no entrar en el `tsc -b` del build
    // ni en el bundle de Vite. `backend/` corre su propia suite.
    include: ['tests/**/*.test.{ts,tsx}'],
    exclude: ['backend/**', 'node_modules/**', 'dist/**'],
    setupFiles: ['./tests/setup.ts', './tests/dom/setup.ts'],
    restoreMocks: true,
    clearMocks: true,
    // Node 25+ trae un `localStorage` global que tapa el de jsdom.
    poolOptions: { forks: { execArgv: ['--no-experimental-webstorage'] } },
  },
});
