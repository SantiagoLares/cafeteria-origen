import { Pool, type QueryResult, type QueryResultRow } from 'pg';
import type { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import config from './config';

export const pool = new Pool({
  host: config.db.host,
  port: config.db.port,
  database: config.db.database,
  user: config.db.user,
  password: config.db.password,
  max: 10,
  idleTimeoutMillis: 30000,
});

pool.on('error', (err) => {
  console.error('[db] error inesperado en el pool:', err.message);
});

let memoria: PGlite | null = null;

/**
 * Verifica que se haya creado realmente una base aislada en memoria.
 */
export function esBaseDePruebaAislada(): boolean {
  return (
    process.env.NODE_ENV === 'test' &&
    memoria !== null
  );
}

/**
 * Inicializa una base PostgreSQL en memoria exclusivamente para E2E.
 */
export async function activarBaseDePruebaAislada(): Promise<void> {
  if (
    process.env.NODE_ENV !== 'test' ||
    process.env.ORIGEN_E2E !== '1'
  ) {
    throw new Error(
      'La base aislada solo puede iniciarse en modo E2E.',
    );
  }

  if (memoria !== null) {
    return;
  }

  const { PGlite } = await import('@electric-sql/pglite');

  const instancia = new PGlite();

  try {
    const esquema = readFileSync(
      join(__dirname, '..', 'docker', 'initdb', '01-esquema.sql'),
      'utf8',
    );

    await instancia.exec(esquema);

    memoria = instancia;
  } catch (err) {
    await instancia.close();
    throw err;
  }
}

/**
 * Ejecuta consultas en la base correspondiente.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function query<T extends QueryResultRow = any>(
  text: string,
  params: unknown[] = [],
): Promise<QueryResult<T>> {
  if (memoria !== null) {
    const resultado = await memoria.query<T>(text, params);

    return {
      command: '',
      rowCount: resultado.affectedRows ?? resultado.rows.length,
      oid: 0,
      fields: [],
      rows: resultado.rows,
    };
  }

  // Nunca utilizar PostgreSQL real como alternativa durante E2E.
  if (process.env.ORIGEN_E2E === '1') {
    throw new Error(
      'El entorno E2E no tiene una base aislada inicializada.',
    );
  }

  return pool.query<T>(text, params);
}