import type { ApolloServer } from '@apollo/server';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import * as db from '../../src/db';
import type { Contexto } from '../../src/graphql/contexto';
import { limiteLogin } from '../../src/graphql/seguridad';
import { crearServidor } from '../../src/graphql/servidor';
import { inicializarBase } from '../../src/inicializar';
import { contextoDe, ejecutar } from '../helpers-graphql';

const LOGIN = `
  mutation Login($usuario: String!, $contrasena: String!) {
    login(usuario: $usuario, contrasena: $contrasena) { id }
  }
`;

let servidor: ApolloServer<Contexto>;

function desdeIp(ip: string): Contexto {
  return { ...contextoDe(), ip };
}

function login(ip: string, contrasena: string, usuario = 'barista') {
  return ejecutar<{ login: { id: string } }>(servidor, LOGIN, { usuario, contrasena }, desdeIp(ip));
}

/** Arma una mutación con `cantidad` login con alias, todos con contraseña incorrecta. */
function loginsConAlias(cantidad: number): string {
  const campos = Array.from(
    { length: cantidad },
    (_, i) => `a${i}: login(usuario: "barista", contrasena: "mala-${i}") { id }`,
  );
  return `mutation Muchos { ${campos.join(' ')} }`;
}

// Cada login verifica la contraseña con bcrypt (costo 12): varios seguidos,
// en paralelo con los demás archivos de seguridad, superan los 5 s por defecto.
describe('Falla 12 en GraphQL: límite de login contado por intento', { timeout: 30000 }, () => {
  beforeAll(async () => {
    await inicializarBase();
    servidor = crearServidor({ produccion: false });
    await servidor.start();
  });

  beforeEach(() => {
    limiteLogin.reiniciar();
  });

  afterAll(async () => {
    await servidor.stop();
  });

  it('CA-1: después de 5 fallidos el sexto responde TOO_MANY_REQUESTS', async () => {
    for (let i = 0; i < 5; i++) {
      const r = await login('10.0.0.1', `mala-${i}`);
      expect(r.errors?.[0].extensions?.code).toBe('UNAUTHENTICATED');
    }

    const sexto = await login('10.0.0.1', 'mala-6');

    expect(sexto.errors?.[0].extensions?.code).toBe('TOO_MANY_REQUESTS');
    expect(sexto.errors?.[0].message).toMatch(/intentos/i);
  });

  it('CA-2: bloqueado aunque la contraseña sea correcta, sin consultar la base', async () => {
    for (let i = 0; i < 5; i++) await login('10.0.0.2', `mala-${i}`);
    vi.mocked(db.query).mockClear();

    const correcto = await login('10.0.0.2', 'cafe123');

    expect(correcto.errors?.[0].extensions?.code).toBe('TOO_MANY_REQUESTS');
    expect(correcto.data).toBeNull();
    expect(db.query).not.toHaveBeenCalled();
  });

  it('CA-3: los logins correctos no cuentan y otra IP no queda bloqueada', async () => {
    for (let i = 0; i < 4; i++) await login('10.0.0.3', `mala-${i}`);
    for (let i = 0; i < 3; i++) {
      const r = await login('10.0.0.3', 'cafe123');
      expect(r.errors).toBeUndefined();
    }
    await login('10.0.0.3', 'mala-5');
    expect((await login('10.0.0.3', 'cafe123')).errors?.[0].extensions?.code).toBe('TOO_MANY_REQUESTS');

    const otraIp = await login('10.0.0.4', 'cafe123');
    expect(otraIp.errors).toBeUndefined();
  });

  it('CA-4: cada login con alias es un intento, aunque viaje junto a uno correcto', async () => {
    for (let i = 0; i < 4; i++) await login('10.0.0.5', `mala-${i}`);

    const mezcla = await ejecutar(
      servidor,
      `mutation Mezcla {
        ok: login(usuario: "barista", contrasena: "cafe123") { id }
        mal: login(usuario: "barista", contrasena: "mala-x") { id }
      }`,
      {},
      desdeIp('10.0.0.5'),
    );

    expect(mezcla.errors?.[0].extensions?.code).toBe('UNAUTHENTICATED');
    expect(mezcla.errors?.[0].path).toEqual(['mal']);
    expect((await login('10.0.0.5', 'cafe123')).errors?.[0].extensions?.code).toBe('TOO_MANY_REQUESTS');
  });

  it('CA-4b: los alias que no se ejecutan no suman intentos', async () => {
    const r = await ejecutar(servidor, loginsConAlias(6), {}, desdeIp('10.0.0.6'));

    expect(r.errors).toHaveLength(1);
    expect(r.errors?.[0].extensions?.code).toBe('UNAUTHENTICATED');

    // Solo se ejecutó un intento: quedan 4 fallidos antes del bloqueo.
    for (let i = 0; i < 4; i++) {
      expect((await login('10.0.0.6', `mala-${i}`)).errors?.[0].extensions?.code).toBe('UNAUTHENTICATED');
    }
    expect((await login('10.0.0.6', 'mala-9')).errors?.[0].extensions?.code).toBe('TOO_MANY_REQUESTS');
  });
});

describe('Falla 26: abuso de alias', () => {
  beforeAll(async () => {
    servidor = crearServidor({ produccion: false });
    await servidor.start();
  });

  beforeEach(() => {
    limiteLogin.reiniciar();
  });

  afterAll(async () => {
    await servidor.stop();
  });

  it('CA-5: una consulta con 10 alias se acepta', async () => {
    const campos = Array.from({ length: 10 }, (_, i) => `y${i}: yo { id }`);

    const r = await ejecutar(servidor, `query DiezAlias { ${campos.join(' ')} }`, {}, contextoDe('cliente'));

    expect(r.errors).toBeUndefined();
  });

  it('CA-6: cien login con alias se rechazan antes de ejecutarse', async () => {
    vi.mocked(db.query).mockClear();

    const r = await ejecutar(servidor, loginsConAlias(100), {}, desdeIp('10.0.0.7'));

    expect(r.errors?.[0].extensions?.code).toBe('TOO_MANY_REQUESTS');
    expect(r.data).toBeUndefined();
    expect(db.query).not.toHaveBeenCalled();

    // No sumó intentos: la IP todavía puede fallar 5 veces antes del bloqueo.
    for (let i = 0; i < 5; i++) {
      expect((await login('10.0.0.7', `mala-${i}`)).errors?.[0].extensions?.code).toBe('UNAUTHENTICATED');
    }
  });

  it('CA-6: los alias dentro de un fragmento también cuentan', async () => {
    const campos = Array.from({ length: 11 }, (_, i) => `n${i}: numero`);
    const consulta = `
      query AliasEnFragmento { pedido(id: "1") { mesa { ...Muchos } } }
      fragment Muchos on Mesa { ${campos.join(' ')} }
    `;

    const r = await ejecutar(servidor, consulta, {}, contextoDe());

    expect(r.errors?.[0].extensions?.code).toBe('TOO_MANY_REQUESTS');
  });
});
