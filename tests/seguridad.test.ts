import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import * as db from '../src/db';

// La identidad de conexión de PostgreSQL no se puede comprobar con el mock de PGlite.
after(async () => { await db.pool.end(); });

test('CA-13 · la aplicación NO se conecta con un superusuario de la base', async () => {
  const { rows } = await db.query(
    `SELECT current_user AS usuario,
            (SELECT rolsuper FROM pg_roles WHERE rolname = current_user) AS es_superusuario`
  );
  assert.equal(
    rows[0].es_superusuario,
    false,
    `La aplicación se conecta como "${rows[0].usuario}", que es superusuario: usá el usuario origen_app con permisos reducidos (mínimos privilegios).`
  );
});
