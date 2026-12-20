import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: [
      'tests/unit/**/*.test.ts',
      'tests/resolvers/**/*.test.ts',
      'tests/integracion/**/*.test.ts',
      'tests/seguridad/**/*.test.ts',
    ],
    // Reemplaza la base real por PostgreSQL en memoria (no hace falta Docker).
    setupFiles: ['tests/setup-db.ts'],
    env: {
      NODE_ENV: 'test',
      DB_USER: 'test',
      DB_PASSWORD: 'test',
    },
  },
});
