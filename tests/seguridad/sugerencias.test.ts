import { describe, expect, it } from 'vitest';
import { crearServidor } from '../../src/graphql/servidor';
import { ejecutar } from '../helpers-graphql';

const CAMPO_CON_ERROR = 'query Mal { productos { nombr } }';

describe('Falla 31: mensajes que filtran el esquema', () => {
  it('CA-3: en producción los errores no traen sugerencias', async () => {
    const servidor = crearServidor({ produccion: true });
    await servidor.start();

    const r = await ejecutar(servidor, CAMPO_CON_ERROR);

    expect(r.errors?.[0].extensions?.code).toBe('GRAPHQL_VALIDATION_FAILED');
    expect(r.errors?.[0].message).not.toMatch(/did you mean/i);
    await servidor.stop();
  });

  it('CA-4: fuera de producción las sugerencias siguen (control)', async () => {
    const servidor = crearServidor({ produccion: false });
    await servidor.start();

    const r = await ejecutar(servidor, CAMPO_CON_ERROR);

    expect(r.errors?.[0].message).toMatch(/did you mean/i);
    await servidor.stop();
  });
});
