import request from 'supertest';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import app from '../../src/app';
import * as db from '../../src/db';
import { inicializarBase } from '../../src/inicializar';
import { capturarRegistros, sesionHttp } from '../helpers-integracion';

// Apollo captura los resolvers al construir el esquema. Observar la función real desde ese momento.
const entrada = vi.hoisted(() => vi.fn());
vi.mock('../../src/graphql/resolvers', async importOriginal => {
  const original = await importOriginal<typeof import('../../src/graphql/resolvers')>();
  const { resolvers } = original;
  const crear = resolvers.Mutation?.crearResena;
  if (typeof crear !== 'function') throw new Error('Falta el resolver de control crearResena');
  return {
    ...original,
    resolvers: {
      ...resolvers,
      Mutation: {
        ...resolvers.Mutation,
        crearResena: vi.fn(crear).mockImplementation((...args: Parameters<typeof crear>) => {
          entrada();
          return crear(...args);
        }),
      },
    },
  };
});

const limite = 100 * 1024;
const marcador = 'privado_á_☕_32';
const json = JSON.stringify({
  query: 'mutation Limite($texto: String!) { crearResena(texto: $texto, puntaje: 5) { texto } }',
  variables: { texto: marcador },
});
let sid: string;

function cuerpo(bytes: number) {
  const texto = json + ' '.repeat(bytes - Buffer.byteLength(json, 'utf8'));
  expect(Buffer.byteLength(texto, 'utf8')).toBe(bytes);
  return texto;
}

function enviar(texto: string) {
  return request(app).post('/graphql').set('Cookie', sid).type('json').send(texto);
}

beforeAll(async () => {
  await inicializarBase();
  sid = await sesionHttp(app, 'cliente');
}, 30000);
beforeEach(() => {
  entrada.mockClear();
  vi.mocked(db.query).mockClear();
});
afterEach(() => { vi.restoreAllMocks(); });

it.each([limite - 1, limite])('CA-1 · falla 32: %i bytes ejecutan exactamente una vez', async bytes => {
  const r = await enviar(cuerpo(bytes));
  expect(r.status).toBe(200);
  expect(r.body.errors).toBeUndefined();
  expect(r.body.data.crearResena.texto).toBe(marcador);
  expect(entrada).toHaveBeenCalledOnce();
});

it.each([limite + 1, 2 * 1024 * 1024])('CA-2 · falla 32: %i bytes se rechazan antes de Apollo', async bytes => {
  capturarRegistros();
  const r = await enviar(cuerpo(bytes));
  expect(r.status).toBe(413);
  expect(entrada).not.toHaveBeenCalled();
  expect(db.query).not.toHaveBeenCalled();
});

it.each([
  { estado: 400, texto: json.slice(0, -1) },
  { estado: 413, texto: cuerpo(limite + 1) },
])('CA-2 y CA-3 · error HTTP $estado legible y sin datos del body', async ({ estado, texto }) => {
  const registros = capturarRegistros();
  const r = await enviar(texto);
  expect(r.status).toBe(estado);
  expect(entrada).not.toHaveBeenCalled();
  expect(db.query).not.toHaveBeenCalled();
  expect(r.type).toBe('application/json');
  expect.soft(r.body.errors?.[0]?.extensions).toEqual({ code: 'BAD_REQUEST' });
  expect.soft(r.body.errors?.[0]?.message).toMatch(/solicitud|petición|tamaño|cuerpo|inválid|excede|supera|demasiado|límite|formato/i);
  for (const valor of [r.text, registros()]) {
    expect.soft(valor.includes(marcador) || valor.includes(sid) || valor.includes('mutation Limite')).toBe(false);
    expect.soft(/stack|SELECT |INSERT INTO|\bat .+?:\d+:\d+|entity\.parse\.failed|PayloadTooLargeError/i.test(valor)).toBe(false);
  }
});
