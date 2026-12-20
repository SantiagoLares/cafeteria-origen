import { inspect } from 'node:util';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import * as db from '../../src/db';
import { crearServidor } from '../../src/graphql/servidor';
import * as usuarios from '../../src/services/usuarios.service';
import { contextoDe, ejecutar } from '../helpers-graphql';

const LISTADO = 'query Usuarios { usuarios { id usuario rol } }';
const PAGINA = `
  query PaginaUsuarios($limite: Int, $offset: Int) {
    usuarios(limite: $limite, offset: $offset) { id usuario rol }
  }
`;
const LOGIN = `
  mutation Ingresar($usuario: String!, $contrasena: String!) {
    login(usuario: $usuario, contrasena: $contrasena) { usuario nombre }
  }
`;
const roles = ['admin', 'cliente', 'mozo', 'barista'] as const;
const clave = 'ClaveDePrueba_294!';
const canales = ['log', 'warn', 'error', 'info', 'debug'] as const;
const filas = Array.from({ length: 52 }, (_, i) => ({
  id: String(i + 1),
  usuario: 'cuenta' + (52 - i),
  rol: roles[i % 4].toUpperCase(),
  nombre: 'Persona ' + (i + 1),
}));
const publicas = filas.map(({ id, usuario, rol }) => ({ id, usuario, rol }));
let servidor: ReturnType<typeof crearServidor>;
let hash: string;

function sinSecretos(respuesta: unknown) {
  const contenido = inspect([respuesta, ...canales.map(
    canal => vi.mocked(console[canal]).mock.calls,
  )], { depth: null, maxArrayLength: null });
  expect(contenido).not.toContain(clave);
  expect(contenido).not.toContain(hash);
}

describe('Funcionalidad 9 · usuarios', () => {
  beforeAll(async () => {
    hash = await usuarios.hashearPassword(clave);
    // El orden de inserción y el alfabético difieren del orden por ID.
    for (const fila of [...filas].reverse()) {
      await db.query(
        'INSERT INTO usuarios (id, username, rol, nombre, password) VALUES ($1,$2,$3,$4,$5)',
        [Number(fila.id), fila.usuario, fila.rol.toLowerCase(), fila.nombre, hash],
      );
    }
    servidor = crearServidor({ produccion: false });
    await servidor.start();
  });

  beforeEach(() => {
    vi.mocked(db.query).mockClear();
    for (const canal of canales) {
      vi.spyOn(console, canal).mockImplementation(() => undefined);
    }
  });

  afterEach(() => vi.restoreAllMocks());
  afterAll(async () => { await servidor.stop(); });

  it.each([undefined, 'cliente', 'mozo', 'barista'] as const)(
    'CA-1: impide listar con alias y fragmento para %s antes de llamar al servicio',
    async rol => {
      const listar = vi.spyOn(usuarios, 'listar');
      const r = await ejecutar(servidor, `
        query Consulta { ...Listado }
        fragment Listado on Query { cuentas: usuarios { id } }
      `, {}, contextoDe(rol));
      expect(r.errors?.[0]).toMatchObject({
        path: ['cuentas'], extensions: { code: rol ? 'FORBIDDEN' : 'UNAUTHENTICATED' },
      });
      expect(r.data).toBeNull();
      expect(listar).not.toHaveBeenCalled();
      expect(db.query).not.toHaveBeenCalled();
    },
  );

  it('CA-2 y CA-6: oculta el fallo del servicio y protege los registros', async () => {
    const listar = vi.spyOn(usuarios, 'listar').mockRejectedValueOnce(
      new Error('SELECT password FROM usuarios ' + clave + ' ' + hash),
    );
    const r = await ejecutar(servidor, LISTADO, {}, contextoDe('admin'));
    expect(listar).toHaveBeenCalledOnce();
    expect(r.data).toBeNull();
    expect(r.errors?.[0]?.message).toBe('Error interno del servidor.');
    expect(r.errors?.[0]?.extensions).toEqual({ code: 'INTERNAL_SERVER_ERROR' });
    expect(JSON.stringify(r)).not.toMatch(/SELECT|stack/i);
    sinSecretos(r);
  });

  it('CA-3 y CA-6: ADMIN recibe los cuatro roles y nombres sin credenciales', async () => {
    const r = await ejecutar(servidor,
      'query Personas { usuarios { id usuario rol nombre } }', {}, contextoDe('admin'));
    expect(r.errors).toBeUndefined();
    expect(r.data?.usuarios).toEqual(filas.slice(0, 50));
    sinSecretos(r);
  });

  it.each(['password', 'hash'])('CA-6: Usuario rechaza el campo %s', async campo => {
    const r = await ejecutar(servidor, `query Privado { usuarios { ${campo} } }`, {}, contextoDe('admin'));
    expect(r.errors?.[0]?.extensions?.code).toBe('GRAPHQL_VALIDATION_FAILED');
    expect(r.data).toBeUndefined();
    expect(db.query).not.toHaveBeenCalled();
    sinSecretos(r);
  });

  it.each(roles)('CA-3: yo protege nombre para %s y conserva los demás campos', async rol => {
    const r = await ejecutar(servidor, 'query Yo { yo { usuario nombre } }', {}, contextoDe(rol));
    if (rol === 'admin') expect(r.errors).toBeUndefined();
    else expect(r.errors?.[0]).toMatchObject({ path: ['yo', 'nombre'], extensions: { code: 'FORBIDDEN' } });
    expect(r.data?.yo).toEqual({ usuario: rol, nombre: rol === 'admin' ? rol : null });
  });

  it.each(roles)('CA-3: login protege nombre para %s desde una sesión anónima', async rol => {
    const { usuario, nombre } = filas[roles.indexOf(rol)];
    const r = await ejecutar(servidor, LOGIN, { usuario, contrasena: clave }, contextoDe());
    if (rol === 'admin') expect(r.errors).toBeUndefined();
    else expect(r.errors?.[0]).toMatchObject({ path: ['login', 'nombre'], extensions: { code: 'FORBIDDEN' } });
    expect(r.data?.login).toEqual({ usuario, nombre: rol === 'admin' ? nombre : null });
  });

  it('CA-3: yo y login siguen disponibles sin pedir nombre', async () => {
    const yo = await ejecutar(servidor, 'query Yo { yo { usuario } }', {}, contextoDe('cliente'));
    expect(yo.errors).toBeUndefined();
    expect(yo.data?.yo).toEqual({ usuario: 'cliente' });
    const { usuario } = filas[1];
    const r = await ejecutar(servidor, `
      mutation Login($usuario: String!, $contrasena: String!) {
        login(usuario: $usuario, contrasena: $contrasena) { usuario }
      }
    `, { usuario, contrasena: clave });
    expect(r.errors).toBeUndefined();
    expect(r.data?.login).toEqual({ usuario });
  });

  it('CA-3 y CA-21: devuelve los primeros 50 por ID sin argumentos', async () => {
    const r = await ejecutar(servidor, LISTADO, {}, contextoDe('admin'));
    expect(r.errors).toBeUndefined();
    expect(r.data?.usuarios).toEqual(publicas.slice(0, 50));
  });

  it.each([[50, 50], [1, 0], [4, 8], [10, 52]])(
    'CA-3 y CA-21: respeta limite %i y offset %i en orden numérico',
    async (limite, offset) => {
      const r = await ejecutar(servidor, PAGINA, { limite, offset }, contextoDe('admin'));
      expect(r.errors).toBeUndefined();
      expect(r.data?.usuarios).toEqual(publicas.slice(offset, offset + limite));
    },
  );

  it.each([[0, 0], [51, 0], [1, -1]])(
    'CA-2 y CA-21: rechaza limite %i y offset %i antes de consultar',
    async (limite, offset) => {
      const r = await ejecutar(servidor, PAGINA, { limite, offset }, contextoDe('admin'));
      expect(r.errors?.[0]?.extensions?.code).toBe('BAD_USER_INPUT');
      expect(db.query).not.toHaveBeenCalled();
    },
  );
});
