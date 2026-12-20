import { beforeAll, describe, expect, it } from 'vitest';
import * as db from '../../src/db';
import { inicializarBase } from '../../src/inicializar';

describe('Base de datos en memoria para los tests', () => {
  beforeAll(async () => {
    await inicializarBase();
  });

  it('carga el catálogo inicial de 20 productos sin necesitar Docker', async () => {
    const { rows } = await db.query<{ n: number | string | bigint }>(
      'SELECT COUNT(*) AS n FROM productos',
    );
    expect(Number(rows[0].n)).toBe(20);
  });
});
