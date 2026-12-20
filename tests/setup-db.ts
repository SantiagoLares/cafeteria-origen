import { vi } from 'vitest';

/**
 * Cada archivo de test usa su propia base PostgreSQL en memoria (PGlite).
 * Se carga el mismo esquema que usa Docker, así los servicios corren sin cambios.
 */
vi.mock('../src/db', async () => {
  const { PGlite } = await import('@electric-sql/pglite');
  const { readFileSync } = await import('node:fs');
  const { join } = await import('node:path');

  const memoria = new PGlite();

  await memoria.exec(
    readFileSync(
      join(process.cwd(), 'docker', 'initdb', '01-esquema.sql'),
      'utf8',
    ),
  );

  return {
    query: vi.fn(
      (texto: string, parametros: unknown[] = []) =>
        memoria.query(texto, parametros),
    ),

    pool: {
      end: async () => undefined,
    },

    esBaseDePruebaAislada: vi.fn(() => true),
  };
});