import { EventEmitter } from 'node:events';
import { inspect } from 'node:util';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { crearServidor } from '../../src/graphql/servidor';
import { contextoDe, ejecutar } from '../helpers-graphql';

const procesos = vi.hoisted(() => {
  const bloqueado = vi.fn(() => { throw new Error('Ejecución no permitida en la prueba'); });
  return {
    spawn: vi.fn(),
    exec: bloqueado,
    execFile: bloqueado,
    execSync: bloqueado,
    execFileSync: bloqueado,
    spawnSync: bloqueado,
    fork: bloqueado,
  };
});

vi.mock('node:child_process', () => ({ ...procesos, default: procesos }));
vi.mock('child_process', () => ({ ...procesos, default: procesos }));

const CONEXION = 'mutation Conexion($host: String!) { probarConexion(host: $host) }';
const CON_ALIAS = `
  mutation Herramientas($host: String!) { ...Prueba }
  fragment Prueba on Mutation { resultado: probarConexion(host: $host) }
`;
let servidor: ReturnType<typeof crearServidor>;

function simular(resultado: 'exito' | 'fallo' | 'timeout' | 'error') {
  procesos.spawn.mockImplementation(() => {
    const proceso = Object.assign(new EventEmitter(), {
      stdout: new EventEmitter(),
      stderr: new EventEmitter(),
      killed: false,
    });
    queueMicrotask(() => {
      if (resultado === 'error') {
        proceso.emit('error', new Error('spawn ping ENOENT detalle_privado'));
        proceso.emit('close', -2, null);
        return;
      }
      proceso.stdout.emit('data', Buffer.from('salida_privada'));
      proceso.stderr.emit('data', Buffer.from('diagnostico_privado'));
      proceso.killed = resultado === 'timeout';
      const codigo = proceso.killed ? null : resultado === 'exito' ? 0 : 1;
      const senal = proceso.killed ? 'SIGTERM' : null;
      proceso.emit('exit', codigo, senal);
      proceso.emit('close', codigo, senal);
    });
    return proceso;
  });
}

function verificarProceso(host: string) {
  expect(procesos.spawn).toHaveBeenCalledOnce();
  const [ejecutable, args, opciones] = procesos.spawn.mock.calls[0];
  expect(ejecutable).toBe('ping');
  expect(args).toEqual(expect.arrayContaining([host]));
  expect(args.filter((arg: string) => arg.includes(host))).toEqual([host]);
  for (const argumento of args) expect(argumento).toMatch(/^\S+$/);
  expect(opciones).toMatchObject({ shell: false, timeout: 10000 });
}

describe('Funcionalidad 9 · probarConexion', () => {
  beforeAll(async () => {
    servidor = crearServidor({ produccion: false });
    await servidor.start();
  });

  beforeEach(() => {
    procesos.spawn.mockReset();
    procesos.exec.mockClear();
    simular('exito');
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    expect(procesos.exec).not.toHaveBeenCalled();
  });

  afterAll(async () => { await servidor.stop(); });

  it.each([undefined, 'cliente', 'mozo', 'barista'] as const)(
    'CA-1: deniega la operación con alias y fragmento para %s sin iniciar procesos',
    async rol => {
      const r = await ejecutar(servidor, CON_ALIAS, { host: 'localhost' }, contextoDe(rol));
      expect(procesos.spawn).not.toHaveBeenCalled();
      expect(r.errors?.[0]).toMatchObject({
        path: ['resultado'], extensions: { code: rol ? 'FORBIDDEN' : 'UNAUTHENTICATED' },
      });
      expect(r.data).toBeNull();
    },
  );

  it.each(['localhost', '127.0.0.1'])(
    'CA-14: ADMIN recibe true para %s con ejecutable fijo, argumentos separados y tiempo limitado',
    async host => {
      const r = await ejecutar(servidor, CONEXION, { host }, contextoDe('admin'));
      verificarProceso(host);
      expect(r.errors).toBeUndefined();
      expect(r.data).toEqual({ probarConexion: true });
    },
  );

  it.each(['fallo', 'timeout'] as const)('CA-14: devuelve false ante %s sin exponer salidas', async caso => {
    simular(caso);
    const host = 'localhost';
    const r = await ejecutar(servidor, CONEXION, { host }, contextoDe('admin'));
    verificarProceso(host);
    expect(r.errors).toBeUndefined();
    expect(r.data).toEqual({ probarConexion: false });
  });

  it.each(['evento', 'excepcion'])('CA-2 y CA-14: controla el fallo de inicio por %s', async caso => {
    if (caso === 'evento') simular('error');
    else procesos.spawn.mockImplementation(() => { throw new Error('ping ENOENT detalle_privado'); });
    const host = '127.0.0.1';
    const r = await ejecutar(servidor, CONEXION, { host }, contextoDe('admin'));
    verificarProceso(host);
    expect(r.data).toBeNull();
    expect(r.errors?.[0]?.extensions).toEqual({ code: 'INTERNAL_SERVER_ERROR' });
    expect(r.errors?.[0]?.message).toBe('Error interno del servidor.');
    expect(inspect([r, vi.mocked(console.error).mock.calls], { depth: null }))
      .not.toMatch(/ping|ENOENT|detalle_privado|stack|127\.0\.0\.1/i);
  });

  it.each([
    '', '   ', 'example.org', '127.0.0.2', '::1', 'localhost.example.org',
    ' localhost', 'localhost ', 'localhost:80', '127.0.0.1 -c 10',
    'localhost; echo prueba', '127.0.0.1 && id', 'localhost|id',
    'localhost$(id)', 'localhost\nid', 'localhost\0',
  ])('CA-15: rechaza %j antes de crear un proceso', async host => {
    const r = await ejecutar(servidor, CONEXION, { host }, contextoDe('admin'));
    expect(procesos.spawn).not.toHaveBeenCalled();
    expect(r.errors?.[0]?.extensions?.code).toBe('BAD_USER_INPUT');
    expect(r.data).toBeNull();
  });
});
