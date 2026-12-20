import { describe, expect, it } from 'vitest';
import { crearServidor } from '../../src/graphql/servidor';
import { ejecutar } from '../helpers-graphql';

const INTROSPECCION = 'query Introspeccion { __schema { types { name } } }';

interface Esquema {
  __schema: { types: { name: string }[] };
}

describe('Falla 25: introspección abierta en producción', () => {
  it('CA-1: en producción rechaza la introspección', async () => {
    const servidor = crearServidor({ produccion: true });
    await servidor.start();

    const r = await ejecutar<Esquema>(servidor, INTROSPECCION);

    expect(r.errors?.length).toBeGreaterThan(0);
    expect(r.data?.__schema).toBeUndefined();
    await servidor.stop();
  });

  it('CA-2: fuera de producción la introspección funciona', async () => {
    const servidor = crearServidor({ produccion: false });
    await servidor.start();

    const r = await ejecutar<Esquema>(servidor, INTROSPECCION);

    expect(r.errors).toBeUndefined();
    expect(r.data?.__schema.types.map((t) => t.name)).toContain('Producto');
    await servidor.stop();
  });
});
