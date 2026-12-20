import type { ApolloServer } from '@apollo/server';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import * as db from '../../src/db';
import type { Contexto } from '../../src/graphql/contexto';
import { limiteLogin } from '../../src/graphql/seguridad';
import { crearServidor } from '../../src/graphql/servidor';
import { inicializarBase } from '../../src/inicializar';
import type { UsuarioSesion } from '../../src/tipos';
import { contextoDe, ejecutar } from '../helpers-graphql';

const LOGIN = `
  mutation Login($usuario: String!, $contrasena: String!) {
    login(usuario: $usuario, contrasena: $contrasena) { id usuario rol }
  }
`;

const LOGOUT = 'mutation Logout { logout }';

const YO = 'query Yo { yo { id usuario rol } }';

interface UsuarioGql {
  id: string;
  usuario: string;
  rol: string;
}

/** Contexto que registra lo que el resolver hace con la sesión. */
function contextoEspia(usuario: UsuarioSesion | null = null) {
  const abiertas: UsuarioSesion[] = [];
  let cerradas = 0;
  const contexto: Contexto = {
    ...contextoDe(),
    usuario,
    sesion: {
      iniciar: (u) => {
        abiertas.push(u);
      },
      cerrar: () => {
        cerradas += 1;
      },
    },
  };
  return { contexto, abiertas, cerradas: () => cerradas };
}

let servidor: ApolloServer<Contexto>;

describe('Funcionalidad 8: sesión', () => {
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

  it('CA-1: login correcto devuelve el usuario con el rol en mayúsculas y abre la sesión', async () => {
    const { contexto, abiertas } = contextoEspia();

    const respuesta = await ejecutar<{ login: UsuarioGql }>(
      servidor,
      LOGIN,
      { usuario: 'barista', contrasena: 'cafe123' },
      contexto,
    );

    expect(respuesta.errors).toBeUndefined();
    expect(respuesta.data?.login.usuario).toBe('barista');
    expect(respuesta.data?.login.rol).toBe('BARISTA');
    expect(respuesta.data?.login.id).toMatch(/^\d+$/);
    expect(abiertas).toHaveLength(1);
    expect(abiertas[0].username).toBe('barista');
    expect(abiertas[0].rol).toBe('barista');
  });

  it('CA-2: mismo mensaje para usuario inexistente y contraseña incorrecta, sin abrir sesión', async () => {
    const malaClave = contextoEspia();
    const inexistente = contextoEspia();

    const r1 = await ejecutar(
      servidor,
      LOGIN,
      { usuario: 'barista', contrasena: 'clave-equivocada' },
      malaClave.contexto,
    );
    const r2 = await ejecutar(
      servidor,
      LOGIN,
      { usuario: 'usuario-que-no-existe-xyz', contrasena: 'x' },
      inexistente.contexto,
    );

    expect(r1.errors?.[0].extensions?.code).toBe('UNAUTHENTICATED');
    expect(r2.errors?.[0].extensions?.code).toBe('UNAUTHENTICATED');
    expect(r1.errors?.[0].message).toBe(r2.errors?.[0].message);
    expect(r1.errors?.[0].message).not.toContain('clave-equivocada');
    expect(r2.errors?.[0].message).not.toContain('usuario-que-no-existe-xyz');
    expect(malaClave.abiertas).toHaveLength(0);
    expect(inexistente.abiertas).toHaveLength(0);
  });

  it.each([
    ['', 'cafe123'],
    ['barista', ''],
  ])('CA-3: login con usuario "%s" y contraseña "%s" responde BAD_USER_INPUT sin consultar la base', async (usuario, contrasena) => {
    vi.mocked(db.query).mockClear();

    const respuesta = await ejecutar(servidor, LOGIN, { usuario, contrasena }, contextoEspia().contexto);

    expect(respuesta.errors?.[0].extensions?.code).toBe('BAD_USER_INPUT');
    expect(db.query).not.toHaveBeenCalled();
  });

  it('CA-4: yo devuelve null para un anónimo, sin errores', async () => {
    const respuesta = await ejecutar<{ yo: UsuarioGql | null }>(servidor, YO, {}, contextoDe());

    expect(respuesta.errors).toBeUndefined();
    expect(respuesta.data?.yo).toBeNull();
  });

  it('CA-4: yo devuelve el usuario de la sesión', async () => {
    const respuesta = await ejecutar<{ yo: UsuarioGql | null }>(servidor, YO, {}, contextoDe('admin'));

    expect(respuesta.errors).toBeUndefined();
    expect(respuesta.data?.yo).toEqual({ id: '1', usuario: 'admin', rol: 'ADMIN' });
  });

  it('CA-5: logout cierra la sesión y devuelve true', async () => {
    const { contexto, cerradas } = contextoEspia({ id: 1, username: 'mozo', rol: 'mozo', nombre: 'Mozo' });

    const respuesta = await ejecutar<{ logout: boolean }>(servidor, LOGOUT, {}, contexto);

    expect(respuesta.errors).toBeUndefined();
    expect(respuesta.data?.logout).toBe(true);
    expect(cerradas()).toBe(1);
  });

  it('CA-5: logout sin sesión también devuelve true', async () => {
    const respuesta = await ejecutar<{ logout: boolean }>(servidor, LOGOUT, {}, contextoEspia().contexto);

    expect(respuesta.errors).toBeUndefined();
    expect(respuesta.data?.logout).toBe(true);
  });

  it.each([["' OR 1=1 --"], ["admin'--"]])(
    'CA-7: el login no acepta el payload SQL %s',
    async (usuario) => {
      const { contexto, abiertas } = contextoEspia();

      const respuesta = await ejecutar(servidor, LOGIN, { usuario, contrasena: 'cualquiera' }, contexto);

      expect(respuesta.errors?.[0].extensions?.code).toBe('UNAUTHENTICATED');
      expect(abiertas).toHaveLength(0);
    },
  );
});
