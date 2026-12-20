import { inspect } from 'node:util';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import * as db from '../../src/db';
import { crearServidor } from '../../src/graphql/servidor';
import * as usuarios from '../../src/services/usuarios.service';
import type { Rol, Usuario } from '../../src/tipos';
import { contextoDe, ejecutar } from '../helpers-graphql';

const ROL = `
  mutation Asignar($id: ID!, $rol: Rol!) { ...Cambio }
  fragment Cambio on Mutation {
    cuenta: cambiarRol(usuarioId: $id, rol: $rol) { id usuario rol nombre }
  }
`;
const CLAVE = `
  mutation ClavePropia($nueva: String!) { cambiarContrasena(nueva: $nueva) }
`;
const anterior = 'Anterior_987!';
const nueva = 'Nueva_654!';
const canales = ['log', 'warn', 'error', 'info', 'debug'] as const;
const roles = ['admin', 'cliente', 'mozo', 'barista'] as const;
let servidor: ReturnType<typeof crearServidor>;
let hash: string;

async function cuentas() {
  return (await db.query<Usuario>('SELECT * FROM usuarios ORDER BY id')).rows;
}

function sesion(rol?: Rol) {
  const ctx = contextoDe(rol);
  if (ctx.usuario && rol) ctx.usuario.id = roles.indexOf(rol) + 1;
  return ctx;
}

function sinSecretos(respuesta: unknown, ...extras: string[]) {
  const registros = canales.map(canal => vi.mocked(console[canal]).mock.calls);
  const texto = inspect([respuesta, registros], { depth: null, maxArrayLength: null });
  for (const valor of [anterior, nueva, hash, ...extras]) expect(texto).not.toContain(valor);
  expect(texto).not.toMatch(/\$2[aby]\$\d\d\$/);
}

async function rechazo(
  operacion: string, variables: Record<string, unknown>, rol: Rol | undefined, codigo: string,
) {
  const antes = await cuentas();
  vi.mocked(db.query).mockClear();
  const r = await ejecutar(servidor, operacion, variables, sesion(rol));
  expect(r.errors?.[0]?.extensions?.code).toBe(codigo);
  expect(r.data == null).toBe(true);
  expect(db.query).not.toHaveBeenCalled();
  expect(await cuentas()).toEqual(antes);
  sinSecretos(r);
}

beforeAll(async () => {
  hash = await usuarios.hashearPassword(anterior);
  servidor = crearServidor({ produccion: false });
  await servidor.start();
});

beforeEach(async () => {
  await db.query('DELETE FROM usuarios');
  for (const [i, rol] of roles.entries()) {
    await db.query(
      'INSERT INTO usuarios (id, username, rol, nombre, password) VALUES ($1,$2,$3,$4,$5)',
      [i + 1, rol, rol, 'Persona ' + i, hash],
    );
  }
  for (const canal of canales) vi.spyOn(console, canal).mockImplementation(() => undefined);
});

afterEach(() => {
  vi.mocked(db.query).mockReset();
  vi.restoreAllMocks();
});

afterAll(async () => { await servidor.stop(); });

describe('Funcionalidad 9 · cambiarRol', () => {
  it.each([undefined, 'cliente', 'mozo', 'barista'] as const)(
    'CA-1: rechaza un cambio ajeno con alias y fragmento para %s',
    rol => rechazo(ROL, { id: '1', rol: 'CLIENTE' }, rol, rol ? 'FORBIDDEN' : 'UNAUTHENTICATED'),
  );

  it.each(['cliente', 'mozo', 'barista'] as const)(
    'CA-5: %s no puede ascenderse a ADMIN',
    rol => rechazo(ROL, { id: roles.indexOf(rol) + 1, rol: 'ADMIN' }, rol, 'FORBIDDEN'),
  );

  it.each([false, true])('CA-5: prohíbe el rol propio con otro ADMIN presente = %s', async otro => {
    if (otro) await db.query('UPDATE usuarios SET rol = $1 WHERE id = $2', ['admin', 2]);
    for (const id of ['1', '001']) {
      for (const rol of ['CLIENTE', 'ADMIN']) {
        await rechazo(ROL, { id, rol }, 'admin', 'FORBIDDEN');
      }
    }
  });

  it.each(['0', '-1', '2.5', '2abc', '2147483648'])(
    'CA-2: ID inválido %s se rechaza antes de consultar',
    id => rechazo(ROL, { id, rol: 'MOZO' }, 'admin', 'BAD_USER_INPUT'),
  );

  it('CA-2: ID válido ausente devuelve NOT_FOUND sin modificar cuentas', async () => {
    const antes = await cuentas();
    const r = await ejecutar(servidor, ROL, { id: '99', rol: 'MOZO' }, sesion('admin'));
    expect(r.errors?.[0]?.extensions?.code).toBe('NOT_FOUND');
    expect(await cuentas()).toEqual(antes);
    sinSecretos(r);
  });

  it('CA-4: el enum rechaza roles desconocidos', () =>
    rechazo(ROL, { id: '2', rol: 'DESCONOCIDO' }, 'admin', 'BAD_USER_INPUT'));

  it.each(roles)('CA-4 y CA-6: persiste únicamente el rol %s de otra cuenta', async rol => {
    const antes = await cuentas();
    const id = rol === 'cliente' ? 3 : 2;
    const destino = antes[id - 1];
    const r = await ejecutar(servidor, ROL, { id, rol: rol.toUpperCase() }, sesion('admin'));
    expect(r.errors).toBeUndefined();
    expect(r.data?.cuenta).toEqual({
      id: String(id), usuario: destino.username, nombre: destino.nombre, rol: rol.toUpperCase(),
    });
    const cambios = vi.mocked(db.query).mock.calls.filter(([sql]) => /UPDATE\s+usuarios/i.test(sql));
    expect(cambios).toHaveLength(1);
    expect(cambios[0][0]).toMatch(/SET\s+rol\s*=\s*\$\d+\s+WHERE\s+id\s*=\s*\$\d+/i);
    expect(await cuentas()).toEqual(antes.map(u => u.id === id ? { ...u, rol } : u));
    sinSecretos(r);
  });

  it.each(['password', 'hash'])('CA-6: no permite seleccionar %s al cambiar rol', campo =>
    rechazo(`mutation Privado { cambiarRol(usuarioId: "2", rol: MOZO) { ${campo} } }`,
      {}, 'admin', 'GRAPHQL_VALIDATION_FAILED'));
});

describe('Funcionalidad 9 · cambiarContrasena', () => {
  it('CA-8: exige sesión', () =>
    rechazo(CLAVE, { nueva }, undefined, 'UNAUTHENTICATED'));

  it('CA-8: ni ADMIN puede indicar otra cuenta', () =>
    rechazo(`mutation Destino($nueva: String!) {
      cambiarContrasena(nueva: $nueva, usuarioId: "2")
    }`, { nueva }, 'admin', 'GRAPHQL_VALIDATION_FAILED'));

  it.each([
    ['vacía', ''],
    ['solo espacios', '        '],
    ['7 puntos de código con caracteres multibyte', '🔑'.repeat(7)],
    ['73 bytes UTF-8', 'ñ'.repeat(36) + 'a'],
  ])('CA-8: rechaza contraseña %s sin escritura', (_caso, valor) =>
    rechazo(CLAVE, { nueva: valor }, 'cliente', 'BAD_USER_INPUT'));

  it.each([
    ['admin', nueva],
    ['cliente', '🔑'.repeat(8)],
    ['mozo', 'ñ'.repeat(36)],
    ['barista', ' clave literal '],
  ] as const)('CA-6, CA-7 y CA-8: %s cambia solo su clave y conserva el valor literal', async (rol, valor) => {
    const antes = await cuentas();
    const r = await ejecutar(servidor, CLAVE, { nueva: valor }, sesion(rol));
    expect(r.errors).toBeUndefined();
    expect(r.data).toEqual({ cambiarContrasena: true });
    const despues = await cuentas();
    const cuenta = despues[roles.indexOf(rol)];
    expect(usuarios.esHashBcrypt(cuenta.password)).toBe(true);
    expect(cuenta.password).not.toBe(hash);
    expect(despues).toEqual(antes.map(u =>
      u.id === cuenta.id ? { ...u, password: cuenta.password } : u));
    sinSecretos(r, valor, cuenta.password);
    expect((await usuarios.autenticar(rol, valor))?.id).toBe(cuenta.id);
    expect(await usuarios.autenticar(rol, anterior)).toBeNull();
  });
});

it.each([
  ['cambiarRol', ROL, { id: '2', rol: 'MOZO' }],
  ['cambiarContrasena', CLAVE, { nueva }],
] as const)('CA-2 y CA-6: %s oculta errores internos y credenciales', async (_nombre, operacion, variables) => {
  const antes = await cuentas();
  vi.mocked(db.query).mockClear().mockRejectedValueOnce(
    new Error('UPDATE usuarios SET password ' + nueva + ' ' + hash),
  );
  const r = await ejecutar(servidor, operacion, variables, sesion('admin'));
  expect(db.query).toHaveBeenCalled();
  expect(r.errors?.[0]?.extensions).toEqual({ code: 'INTERNAL_SERVER_ERROR' });
  expect(r.errors?.[0]?.message).toBe('Error interno del servidor.');
  expect(JSON.stringify(r)).not.toMatch(/UPDATE|stack/i);
  sinSecretos(r);
  expect(await cuentas()).toEqual(antes);
});
