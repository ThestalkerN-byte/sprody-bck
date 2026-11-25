import { defineConfig } from 'vitest/config';
import tsconfigPaths from 'vite-tsconfig-paths';

// Tests de integración contra un Postgres real con database/schema.sql cargado.
// Se saltean solos si no está definida TEST_DATABASE_URL.
export default defineConfig({
  plugins: [tsconfigPaths()],
  test: {
    globals: true,
    root: './',
    include: ['**/*.pg-spec.ts'],
    fileParallelism: false,
  },
});
